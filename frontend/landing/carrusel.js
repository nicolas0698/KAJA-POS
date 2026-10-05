/* CARRUSEL DEL HERO: las pantallas del panel se desplazan solas hacia los
   lados. Se pausa al pasar el mouse o al usar el teclado, y arranca de nuevo
   solo cuando la pestana vuelve a verse. */
(function () {
  /* main.js dibuja la pagina en DOMContentLoaded: el carrusel arranca
     despues para encontrar los elementos ya renderizados. */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarCarrusel);
  } else {
    iniciarCarrusel();
  }

  function iniciarCarrusel() {
  const raiz = document.getElementById('kajaCarrusel');
  const pista = document.getElementById('kajaCarruselPista');
  const puntos = document.getElementById('kajaCarruselPuntos');
  if (!raiz || !pista || !puntos) return;

  const slides = Array.from(pista.querySelectorAll('.kaja-slide'));
  if (slides.length < 2) return;

  const nombres = ['Dashboard', 'Ventas', 'Inventario', 'Turnos'];
  let actual = 0;
  let temporizador = null;
  const ESPERA = 4200;

  slides.forEach((_, i) => {
    const punto = document.createElement('button');
    punto.type = 'button';
    punto.className = 'kaja-carrusel-punto';
    punto.setAttribute('role', 'tab');
    punto.setAttribute('aria-label', nombres[i] || 'Pantalla ' + (i + 1));
    punto.addEventListener('click', () => { irA(i); reiniciar(); });
    puntos.appendChild(punto);
  });

  function irA(indice) {
    actual = (indice + slides.length) % slides.length;
    pista.style.transform = 'translateX(' + (-actual * 100) + '%)';
    Array.from(puntos.children).forEach((p, i) => {
      p.classList.toggle('activo', i === actual);
      p.setAttribute('aria-selected', String(i === actual));
    });
    slides.forEach((s, i) => s.classList.toggle('visible', i === actual));
  }

  function siguiente() { irA(actual + 1); }
  function anterior() { irA(actual - 1); }

  function parar() {
    if (temporizador) { clearInterval(temporizador); temporizador = null; }
  }
  function arrancar() {
    parar();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    temporizador = setInterval(siguiente, ESPERA);
  }
  function reiniciar() { parar(); arrancar(); }

  raiz.querySelectorAll('[data-kaja-slide]').forEach((boton) => {
    boton.addEventListener('click', () => {
      const paso = Number(boton.dataset.kajaSlide);
      if (paso < 0) anterior(); else siguiente();
      reiniciar();
    });
  });

  /* Al entrar con el mouse se pausa para poder mirar la pantalla tranquila. */
  raiz.addEventListener('mouseenter', parar);
  raiz.addEventListener('mouseleave', arrancar);
  raiz.addEventListener('focusin', parar);
  raiz.addEventListener('focusout', arrancar);

  /* No se mueve solo si la pestana no se ve. */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) parar(); else arrancar();
  });

  irA(0);
  arrancar();
  }
})();