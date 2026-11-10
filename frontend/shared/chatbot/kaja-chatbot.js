/* ==========================================================================
   ASISTENTE VIRTUAL KAJA (widget flotante)
   Se usa en la pagina publica (landing) y en el panel interno.
   Es autonomo: no depende de frameworks, solo del DOM.

   Uso en cualquier pagina:
     <link rel="stylesheet" href="/shared/chatbot/kaja-chatbot.css">
     <script src="/shared/chatbot/kaja-chatbot.js"
             data-logo="/landing/assets/logo-kaja.png"></script>
   ========================================================================== */
(function () {
  'use strict';

  const script = document.currentScript;
  const LOGO = (script && script.dataset && script.dataset.logo) || '/landing/assets/logo-kaja.png';

  /* Base de conocimiento: cada entrada tiene un patron y una respuesta */
  const CONOCIMIENTO = [
    {
      patron: /(hola|buenas|buen dia|buenas tardes|buenas noches|hey)/i,
      respuesta: 'Hola 👋 Soy el asistente de <strong>KAJA</strong>. Preguntame por inventario, ventas, turnos, usuarios o empresas.'
    },
    {
      patron: /(que es kaja|que hace kaja|kaja)/i,
      respuesta: '<strong>KAJA</strong> es un sistema de gestion empresarial: inventario, ventas con factura, usuarios por rol, roles y permisos, programacion de turnos y reportes.'
    },
    {
      patron: /(inventario|stock|existencias|producto|categoria)/i,
      respuesta: 'En <strong>Inventario</strong> puedes agregar productos, editarlos, categorizarlos, importarlos desde <strong>Excel</strong> y exportarlos. El boton <em>Importar Excel</em> crea o actualiza segun el codigo del producto.'
    },
    {
      patron: /(excel|importar|cargar|plantilla)/i,
      respuesta: 'Para cargar inventario: en Inventario pulsa <strong>Plantilla</strong>, descargas el archivo, lo llenas y luego <strong>Importar Excel</strong>. Las columnas aceptadas son codigo, nombre, categoria, precio_compra, precio, stock, descripcion y activo.'
    },
    {
      patron: /(venta|ventas|caja|factura|ticket)/i,
      respuesta: 'En <strong>Ventas</strong> registras la venta, generas la factura y puedes <strong>anular</strong> o <strong>eliminar</strong> el registro. Al anular o eliminar se devuelve el stock del inventario.'
    },
    {
      patron: /(turno|turnos|horario|agenda)/i,
      respuesta: '<strong>Turnos</strong> es una funcion del <strong>plan PRO</strong>: hay una rejilla por semana, cada fila es un empleado y cada columna un dia. Elige un turno (MANANA, TARDE, NOCHE o FINDE) en la paleta y pulsa la celda para asignarlo; se guarda solo. Tambien puedes arrastrar la etiqueta. Para quitar un turno, pulsa la celda sin ningun turno seleccionado. Si tu empresa esta en FREE veras el aviso de mejora.'
    },
    {
      patron: /(empresa|empresas|crear empresa|registro)/i,
      respuesta: 'Las empresas las crea el <strong>desarrollador</strong> desde Empresas &rarr; Nueva empresa. Se guardan en la base de datos junto con su usuario administrador, y sus credenciales se muestran al crearlas.'
    },
    {
      patron: /(login|entrar|acceso|contrasena)/i,
      respuesta: 'El acceso tiene dos pasos: primero validas el <strong>NIT</strong> y la contrasena de la empresa, luego eliges tu usuario y escribes tu contrasena. Las cuentas las crea el desarrollador.'
    },
    {
      patron: /(rol|roles|permiso|permisos)/i,
      respuesta: 'Los roles son <strong>ADMINISTRADOR</strong>, <strong>CAJERO</strong>, <strong>INVENTARIO</strong>, <strong>EDITOR</strong> y <strong>DESARROLLADOR</strong>. Cada rol tiene permisos distintos sobre productos, ventas, usuarios y empresas.'
    },
    {
      patron: /(gracias|que mas)/i,
      respuesta: 'Con gusto. Si necesitas ayuda con algo mas, escribe tu pregunta.'
    }
  ];

  /* Estructura del widget */
  const contenedor = document.createElement('div');
  contenedor.className = 'kaja-chat';
  contenedor.innerHTML = `
    <button class="kaja-chat-fab" id="kajaChatFab" aria-label="Abrir asistente KAJA" title="Abrir asistente KAJA">
      <span class="kaja-chat-fab-icon"><i class="fa-solid fa-comment-dots"></i></span>
      <span class="kaja-chat-ping" aria-hidden="true"></span>
    </button>

    <section class="kaja-chat-panel" id="kajaChatPanel" aria-hidden="true">
      <header class="kaja-chat-head">
        <img src="${LOGO}" alt="" class="kaja-chat-avatar">
        <div class="kaja-chat-title">
          <strong>Asistente KAJA</strong>
          <small><span class="kaja-chat-dot"></span> En linea</small>
        </div>
        <button class="kaja-chat-close" id="kajaChatClose" aria-label="Cerrar">&times;</button>
      </header>

      <div class="kaja-chat-body" id="kajaChatBody">
        <div class="kaja-bubble bot" id="kajaBubble">
          Hola 👋 Soy el asistente de <strong>KAJA</strong>.<br>
          Preguntame por inventario, ventas, turnos, usuarios o empresas.
        </div>
      </div>

      <div class="kaja-chat-quick">
        <button data-q="¿Qué puedo hacer en el inventario?">Inventario</button>
        <button data-q="¿Cómo importo desde Excel?">Importar Excel</button>
        <button data-q="¿Cómo funcionan los turnos?">Turnos</button>
        <button data-q="¿Quién crea las empresas?">Empresas</button>
      </div>

      <footer class="kaja-chat-foot">
        <input type="text" id="kajaChatInput" placeholder="Escribe tu pregunta..." autocomplete="off" />
        <button id="kajaChatSend" aria-label="Enviar"><i class="fa-solid fa-paper-plane"></i></button>
      </footer>
    </section>`;

  document.body.appendChild(contenedor);

  const fab = contenedor.querySelector('#kajaChatFab');
  const panel = contenedor.querySelector('#kajaChatPanel');
  const botonCerrar = contenedor.querySelector('#kajaChatClose');
  const cuerpo = contenedor.querySelector('#kajaChatBody');
  const entrada = contenedor.querySelector('#kajaChatInput');
  const botonEnviar = contenedor.querySelector('#kajaChatSend');
  const rapidas = contenedor.querySelector('.kaja-chat-quick');

  const abrir = () => {
    panel.classList.add('abierto');
    panel.setAttribute('aria-hidden', 'false');
    fab.classList.add('oculto');
    setTimeout(() => entrada.focus(), 220);
  };

  const ocultar = () => {
    panel.classList.remove('abierto');
    panel.setAttribute('aria-hidden', 'true');
    fab.classList.remove('oculto');
  };


  /* CIERRE AL SACAR EL MOUSE: si el puntero sale del widget, se cierra solo.
     Se espera un instante para no cerrarlo al pasar por encima camino del
     campo de texto, y no se cierra si el usuario esta escribiendo. */
  let temporizadorCierre = null;
  function cancelarCierre() {
    if (temporizadorCierre) { clearTimeout(temporizadorCierre); temporizadorCierre = null; }
  }
  function programarCierre() {
    cancelarCierre();
    temporizadorCierre = setTimeout(() => {
      if (entrada && String(entrada.value || '').trim() !== '') return;
      if (panel.classList.contains('abierto')) ocultar();
    }, 700);
  }
  contenedor.addEventListener('mouseenter', cancelarCierre);
  contenedor.addEventListener('mouseleave', programarCierre);
  fab.addEventListener('click', abrir);
  botonCerrar.addEventListener('click', ocultar);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && panel.classList.contains('abierto')) ocultar();
  });

  /* UNA SOLA BURBUJA: la respuesta anterior se reemplaza con animacion.
     No hay historial, solo el mensaje actual del asistente. */
  function mostrarRespuesta(texto) {
    cuerpo.classList.add('cambiando');
    setTimeout(() => {
      cuerpo.innerHTML = '';
      const nodo = document.createElement('div');
      nodo.className = 'kaja-bubble bot';
      nodo.innerHTML = texto;
      cuerpo.appendChild(nodo);
      cuerpo.classList.remove('cambiando');
    }, 180);
  }

  async function responderIA(pregunta) {
    const endpoint = (window.KAJA_CONFIG && window.KAJA_CONFIG.aiEndpoint) || '/api/chat';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: pregunta }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      return data && (data.reply || data.respuesta || data.message) || null;
    } catch {
      return null;
    }
  }

  async function responder(pregunta) {
    const encontrado = CONOCIMIENTO.find((item) => item.patron.test(pregunta));
    cuerpo.classList.add('pensando');
    const respuestaIA = await responderIA(pregunta);
    cuerpo.classList.remove('pensando');
    mostrarRespuesta(
      respuestaIA
        || (encontrado
          ? encontrado.respuesta
          : 'No tengo esa información todavía. Prueba con <strong>inventario</strong>, <strong>ventas</strong>, <strong>turnos</strong> o <strong>empresas</strong>.')
    );
  }

  function preguntar(texto) {
    const limpio = String(texto || '').trim();
    if (!limpio) return;
    entrada.value = '';
    responder(limpio);
  }

  botonEnviar.addEventListener('click', () => preguntar(entrada.value));
  entrada.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') preguntar(entrada.value);
  });
  rapidas.addEventListener('click', (event) => {
    const boton = event.target.closest('[data-q]');
    if (boton) preguntar(boton.dataset.q);
  });
})();
