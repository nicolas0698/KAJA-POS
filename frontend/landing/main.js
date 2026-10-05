const NAV_LINKS = [
  { label: "Inicio", href: "#inicio" },
  { label: "Módulos", href: "#modulos" },
  { label: "Tecnologías", href: "#skills" }
];

const CONTACT_ITEMS = [
  {
    href: "https://wa.me/573213775435",
    icon: "fa-brands fa-whatsapp",
    label: "321 377 5435",
    external: true,
    raw: "https://wa.me/573213775435"
  },
  {
    href: "mailto:jnvillalba98@gmail.com",
    icon: "fa-regular fa-envelope",
    label: "jnvillalba98@gmail.com",
    external: false,
    raw: "mailto:jnvillalba98@gmail.com"
  }
];

const MODULES = [
  { icon: "fas fa-boxes-stacked", title: "Inventario", text: "Consulta rápida del stock, categorías personalizadas y gestión de existencias." },
  { icon: "fas fa-tags", title: "Productos", text: "Administra precios, categorías, estados y disponibilidad operativa." },
  { icon: "fas fa-file-invoice-dollar", title: "Facturación", text: "Generación de factura electrónica y vista directa para imprimir desde la pantalla." },
  { icon: "fas fa-chart-column", title: "Reportes por caja", text: "Monitorea movimientos, ventas y reportes del día por cada caja operativa." },
  { icon: "fas fa-mobile-screen-button", title: "Módulo móvil", text: "Control de operaciones clave desde dispositivos móviles con acceso rápido y seguimiento en tiempo real." },
  { icon: "fas fa-user-shield", title: "Usuarios y roles", text: "Control de accesos para administradores, cajeros y perfiles con permisos." },
  { icon: "fas fa-building", title: "Empresas", text: "Gestión centralizada de datos y configuración institucional del sistema." }
];

const TECHNOLOGIES = [
  { icon: "fas fa-code", title: "HTML" },
  { icon: "fas fa-paint-brush", title: "CSS" },
  { icon: "fas fa-bolt", title: "JavaScript" },
  { icon: "fas fa-server", title: "Node.js" },
  { icon: "fas fa-route", title: "Express" },
  { icon: "fas fa-database", title: "MySQL" }
];

const ADVANTAGES = [
  { icon: "fas fa-chart-line", title: "Control visual", text: "Monitorea stock, desempeño y operaciones con información más clara y rápida." },
  { icon: "fas fa-shield-halved", title: "Seguridad", text: "Accesos definidos por roles para proteger la información y la administración del sistema." },
  { icon: "fas fa-gears", title: "Escalabilidad", text: "Diseñado para acompasar el crecimiento del negocio y sumar más funciones sin rehacerlo." },
  { icon: "fas fa-headset", title: "Soporte cercano", text: "Contacto directo para resolver dudas y acompañar la operación del sistema de forma ágil." }
];

function buildNavigation() {
  return NAV_LINKS.map((link) => `
    <a href="${link.href}">${link.label}</a>
  `).join("");
}

function buildContactLinks() {
  return CONTACT_ITEMS.map((item) => `
    <a
      class="contact-pill"
      href="${item.href}"
      ${item.external ? 'target="_blank" rel="noreferrer"' : ""}
    >
      <i class="${item.icon}"></i>
      ${item.label}
    </a>
  `).join("");
}

function buildCards(items, className) {
  return items.map((item) => `
    <article class="${className}">
      <i class="${item.icon}"></i>
      <h3>${item.title}</h3>
      ${item.text ? `<p>${item.text}</p>` : ""}
    </article>
  `).join("");
}

function renderApp() {
  const app = document.getElementById("app");

  app.innerHTML = `
    <header class="navbar">
      <div class="logo">
        <img src="assets/logo-kaja.png" alt="Logo KAJA" />
      </div>

      <button class="nav-toggle" aria-label="Abrir menú" aria-expanded="false">
        <span></span>
        <span></span>
        <span></span>
      </button>

      <nav class="nav-links" aria-label="Navegación principal">
        ${buildNavigation()}
      </nav>

      <div class="user" aria-label="Contacto de KAJA">
        <button class="contact-toggle" type="button" aria-expanded="false">
          <span>Contacto</span>
          <i class="fa-solid fa-chevron-down"></i>
        </button>
        <div class="user-links">
          ${buildContactLinks()}
        </div>
      </div>
    </header>

    <main class="page-shell">
      <section class="hero" id="inicio">
        <div class="hero-inner">
          <div class="hero-copy reveal">
            <span class="eyebrow">SOFTWARE EMPRESARIAL</span>
            <h1>KAJA</h1>
            <p>
              Centraliza inventario, facturación, usuarios, empresas y reportes en una plataforma clara,
              ordenada y preparada para operar con rapidez.
            </p>

            <div class="hero-actions">
              <button class="primary-btn admin-btn" type="button">Ingresar a mi empresa</button>
              <button class="secondary-btn" type="button" onclick="document.getElementById('modulos').scrollIntoView({behavior:'smooth'})">Ver módulos</button>
            </div>
          </div>

          <div class="hero-panel reveal">
            <div class="kaja-carrusel" id="kajaCarrusel">
              <div class="kaja-carrusel-pista" id="kajaCarruselPista">

                <article class="panel-card kaja-dash-mock kaja-slide" aria-label="Dashboard">
                  <div class="kaja-dash-top">
                    <div class="kaja-dash-brand">
                      <img src="assets/logo-kaja.png" alt="Logo KAJA" class="mini-brand-logo" />
                      <div><strong>Panel KAJA</strong><small>Control central de operación</small></div>
                    </div>
                    <span class="status">En línea</span>
                  </div>
                  <div class="kaja-dash-body">
                    <aside class="kaja-dash-side">
                      <span class="kaja-dash-item active">Dashboard</span>
                      <span class="kaja-dash-item">Ventas</span>
                      <span class="kaja-dash-item">Inventario</span>
                      <span class="kaja-dash-item">Turnos</span>
                      <span class="kaja-dash-item">Empresas</span>
                    </aside>
                    <div class="kaja-dash-main">
                      <div class="kaja-dash-kpis">
                        <div class="kaja-kpi"><span class="kaja-kpi-ico blue"><i class="fa-solid fa-sack-dollar"></i></span><div><small>Ventas del día</small><strong>$1.248.000</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico gold"><i class="fa-solid fa-file-invoice"></i></span><div><small>Facturas</small><strong>32</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico gold"><i class="fa-solid fa-receipt"></i></span><div><small>Ticket prom.</small><strong>$39.000</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico red"><i class="fa-solid fa-boxes-stacked"></i></span><div><small>Valor inventario</small><strong>$8.4M</strong></div></div>
                      </div>
                      <div class="kaja-dash-chart" aria-label="Ventas por día">
                        <span style="height:35%"></span>
                        <span style="height:48%"></span>
                        <span style="height:62%"></span>
                        <span style="height:52%"></span>
                        <span style="height:78%"></span>
                        <span style="height:70%"></span>
                        <span style="height:95%"></span>
                      </div>
                      <div class="kaja-dash-list">
                        <div class="kaja-dash-row"><span>Monitor Samsung 24</span><b>13 und</b></div>
                        <div class="kaja-dash-row"><span>SSD Kingston 480GB</span><b>12 und</b></div>
                        <div class="kaja-dash-row"><span>Router TP-Link</span><b>9 und</b></div>
                      </div>
                    </div>
                  </div>
                </article>

                <article class="panel-card kaja-dash-mock kaja-slide kaja-slide-caja" aria-label="Caja">
                  <div class="kaja-dash-top">
                    <div class="kaja-dash-brand">
                      <img src="assets/logo-kaja.png" alt="Logo KAJA" class="mini-brand-logo" />
                      <div><strong>Caja</strong><small>Punto de venta</small></div>
                    </div>
                    <span class="status">Caja principal</span>
                  </div>
                  <div class="kaja-dash-body">
                    <aside class="kaja-dash-side">
                      <span class="kaja-dash-item">Dashboard</span>
                      <span class="kaja-dash-item active">Caja</span>
                      <span class="kaja-dash-item">Ventas</span>
                      <span class="kaja-dash-item">Inventario</span>
                    </aside>
                    <div class="kaja-dash-main">
                      <div class="kaja-caja">
                        <div class="kaja-caja-izq">
                          <div class="kaja-caja-buscar"><i class="fa-solid fa-magnifying-glass"></i> Buscar o escanear</div>
                          <div class="kaja-caja-prods">
                            <div class="kaja-caja-prod"><b>Monitor Samsung 24</b><small>13 disp</small><span>$289.900</span></div>
                            <div class="kaja-caja-prod"><b>SSD Kingston 480GB</b><small>12 disp</small><span>$149.900</span></div>
                            <div class="kaja-caja-prod"><b>Router TP-Link</b><small>9 disp</small><span>$95.000</span></div>
                          </div>
                        </div>
                        <div class="kaja-caja-der">
                          <div class="kaja-caja-ticket">
                            <div class="kaja-caja-linea"><span>Monitor Samsung 24</span><b>$289.900</b></div>
                            <div class="kaja-caja-linea"><span>SSD Kingston 480GB</span><b>$299.800</b></div>
                          </div>
                          <div class="kaja-caja-tot">
                            <div><span>Subtotal</span><b>$589.700</b></div>
                            <div><span>IVA 19%</span><b>$112.043</b></div>
                            <div class="kaja-caja-total"><span>Total</span><b>$701.743</b></div>
                          </div>
                          <div class="kaja-caja-pagos">
                            <span class="on">EFECTIVO</span><span>NEQUI</span><span>DAVIPLATA</span><span>TARJETA</span>
                          </div>
                          <div class="kaja-caja-cta"><i class="fa-solid fa-receipt"></i> Cobrar FV-1043</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>

                <article class="panel-card kaja-dash-mock kaja-slide" aria-label="Ventas">
                  <div class="kaja-dash-top">
                    <div class="kaja-dash-brand">
                      <img src="assets/logo-kaja.png" alt="Logo KAJA" class="mini-brand-logo" />
                      <div><strong>Ventas</strong><small>Punto de venta y facturación</small></div>
                    </div>
                    <span class="status">En línea</span>
                  </div>
                  <div class="kaja-dash-body">
                    <aside class="kaja-dash-side">
                      <span class="kaja-dash-item">Dashboard</span>
                      <span class="kaja-dash-item active">Ventas</span>
                      <span class="kaja-dash-item">Inventario</span>
                      <span class="kaja-dash-item">Empresas</span>
                    </aside>
                    <div class="kaja-dash-main">
                      <div class="kaja-dash-kpis">
                        <div class="kaja-kpi"><span class="kaja-kpi-ico blue"><i class="fa-solid fa-cash-register"></i></span><div><small>Total vendido</small><strong>$4.860.000</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico gold"><i class="fa-solid fa-receipt"></i></span><div><small>Comprobantes</small><strong>128</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico blue"><i class="fa-solid fa-user-check"></i></span><div><small>Cajeros</small><strong>4</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico green"><i class="fa-solid fa-chart-line"></i></span><div><small>Crecimiento</small><strong>+12%</strong></div></div>
                      </div>
                      <div class="kaja-dash-list">
                        <div class="kaja-dash-row"><span>Factura FV-1042</span><b>$186.400</b></div>
                        <div class="kaja-dash-row"><span>Factura FV-1041</span><b>$92.700</b></div>
                        <div class="kaja-dash-row"><span>Factura FV-1040</span><b>$311.900</b></div>
                        <div class="kaja-dash-row"><span>Factura FV-1039</span><b>$58.200</b></div>
                      </div>
                    </div>
                  </div>
                </article>

                <article class="panel-card kaja-dash-mock kaja-slide" aria-label="Inventario">
                  <div class="kaja-dash-top">
                    <div class="kaja-dash-brand">
                      <img src="assets/logo-kaja.png" alt="Logo KAJA" class="mini-brand-logo" />
                      <div><strong>Inventario</strong><small>Productos y existencias</small></div>
                    </div>
                    <span class="status">En línea</span>
                  </div>
                  <div class="kaja-dash-body">
                    <aside class="kaja-dash-side">
                      <span class="kaja-dash-item">Dashboard</span>
                      <span class="kaja-dash-item">Ventas</span>
                      <span class="kaja-dash-item active">Inventario</span>
                      <span class="kaja-dash-item">Turnos</span>
                    </aside>
                    <div class="kaja-dash-main">
                      <div class="kaja-dash-kpis">
                        <div class="kaja-kpi"><span class="kaja-kpi-ico blue"><i class="fa-solid fa-boxes-stacked"></i></span><div><small>Productos</small><strong>486</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico red"><i class="fa-solid fa-triangle-exclamation"></i></span><div><small>Stock crítico</small><strong>14</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico green"><i class="fa-solid fa-arrow-trend-up"></i></span><div><small>Entradas mes</small><strong>320</strong></div></div>
                        <div class="kaja-kpi"><span class="kaja-kpi-ico red"><i class="fa-solid fa-arrow-trend-down"></i></span><div><small>Salidas mes</small><strong>298</strong></div></div>
                      </div>
                      <div class="kaja-dash-list">
                        <div class="kaja-dash-row"><span>Monitor Samsung 24</span><b>13 und</b></div>
                        <div class="kaja-dash-row"><span>SSD Kingston 480GB</span><b>12 und</b></div>
                        <div class="kaja-dash-row"><span>Router TP-Link</span><b>9 und</b></div>
                        <div class="kaja-dash-row"><span>Cable de red (caja)</span><b>6 und</b></div>
                      </div>
                    </div>
                  </div>
                </article>

                <article class="panel-card kaja-dash-mock kaja-slide" aria-label="Turnos">
                  <div class="kaja-dash-top">
                    <div class="kaja-dash-brand">
                      <img src="assets/logo-kaja.png" alt="Logo KAJA" class="mini-brand-logo" />
                      <div><strong>Turnos</strong><small>Programación del equipo</small></div>
                    </div>
                    <span class="status">En línea</span>
                  </div>
                  <div class="kaja-dash-body">
                    <aside class="kaja-dash-side">
                      <span class="kaja-dash-item">Dashboard</span>
                      <span class="kaja-dash-item active">Turnos</span>
                      <span class="kaja-dash-item">Empresas</span>
                      <span class="kaja-dash-item">Usuarios</span>
                    </aside>
                    <div class="kaja-dash-main">
                      <div class="kaja-dash-table">
                        <div class="kaja-dash-th"><span>Empleado</span><span>Lun</span><span>Mar</span><span>Mie</span></div>
                        <div class="kaja-dash-tr"><span>Luis Rol</span><span><span class="turno-pill turno-mañana">MAÑANA</span></span><span><span class="turno-pill turno-tarde">TARDE</span></span><span><span class="turno-pill turno-noche">NOCHE</span></span></div>
                        <div class="kaja-dash-tr"><span>Ana Torres</span><span><span class="turno-pill turno-tarde">TARDE</span></span><span><span class="turno-pill turno-mañana">MAÑANA</span></span><span><span class="turno-pill turno-finde">FINDE</span></span></div>
                        <div class="kaja-dash-tr"><span>Carlos Medina</span><span><span class="turno-pill turno-noche">NOCHE</span></span><span><span class="turno-pill turno-noche">NOCHE</span></span><span><span class="turno-pill turno-mañana">MAÑANA</span></span></div>
                        <div class="kaja-dash-tr"><span>Sara Ríos</span><span><span class="turno-pill turno-finde">FINDE</span></span><span><span class="turno-pill turno-libre">LIBRE</span></span><span><span class="turno-pill turno-libre">LIBRE</span></span></div>
                      </div>
                    </div>
                  </div>
                </article>

              </div>
              <div class="kaja-carrusel-controles">
                <button type="button" class="kaja-carrusel-btn" data-kaja-slide="-1" aria-label="Pantalla anterior"><i class="fa-solid fa-chevron-left"></i></button>
                <div class="kaja-carrusel-puntos" id="kajaCarruselPuntos" role="tablist" aria-label="Seleccionar pantalla"></div>
                <button type="button" class="kaja-carrusel-btn" data-kaja-slide="1" aria-label="Pantalla siguiente"><i class="fa-solid fa-chevron-right"></i></button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="modules reveal" id="modulos">
        <div class="section-header">
          <span class="eyebrow eyebrow-dark">Módulos inteligentes</span>
          <h2>Todo lo que necesitas para operar con orden</h2>
          <p>Herramientas enfocadas en productividad, datos claros y decisiones rápidas.</p>
        </div>

        <div class="modules-grid">
          ${buildCards(MODULES, "module-card")}
        </div>
      </section>

      <section class="skills reveal" id="skills">
        <div class="section-header">
          <span class="eyebrow eyebrow-dark">Tecnología</span>
          <h2>Tecnologías implementadas</h2>
          <p>Una base moderna para un sistema robusto, escalable y preparado para crecer.</p>
        </div>

        <div class="skills-grid">
          ${buildCards(TECHNOLOGIES, "skill-card")}
        </div>
      </section>

      <section class="extra-showcase reveal">
        <div class="section-header">
          <span class="eyebrow eyebrow-dark">Ventajas</span>
          <h2>KAJA está pensado para crecer contigo</h2>
          <p>Un sistema práctico, ordenado y listo para gestionar inventario, ventas y operaciones diarias sin complicaciones.</p>
        </div>

        <div class="showcase-grid">
          ${buildCards(ADVANTAGES, "showcase-card")}
        </div>
      </section>
    </main>

    <footer>
      <div class="footer-brand">
        <span class="footer-mark">
          <img src="assets/logo-kaja.png" alt="Logo KAJA" class="footer-logo" />
        </span>
        <span class="footer-rights">&copy; 2026 - Kaja. Todos los derechos reservados.</span>
      </div>
    </footer>
  `;

  bindLandingEvents();
}

function bindLandingEvents() {
  const navToggle = document.querySelector(".nav-toggle");
  const navLinks = document.querySelector(".nav-links");
  const adminBtn = document.querySelector(".admin-btn");
  const contactToggle = document.querySelector(".contact-toggle");
  const contactMenu = document.querySelector(".user-links");

  if (navToggle && navLinks) {
    navToggle.addEventListener("click", () => {
      const isOpen = navLinks.classList.toggle("menu-open");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });

    navLinks.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        navLinks.classList.remove("menu-open");
        navToggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* BOTON "ACCEDER AL SISTEMA": siempre apunta al panel interno (/panel/),
     con rutas alternativas por si se abre el archivo directamente desde el disco. */
  if (adminBtn) {
    adminBtn.addEventListener("click", () => {
      const candidatos = ["/panel/", "panel/index.html", "../panel/index.html"];
      const actual = window.location.pathname;
      const destino = candidatos.find((candidato) => {
        try {
          const url = new URL(candidato, window.location.href);
          return url.pathname && url.pathname !== actual;
        } catch (error) {
          return false;
        }
      }) || "/panel/";
      window.location.href = destino;
    });
  }

  if (contactToggle && contactMenu) {
    contactToggle.addEventListener("click", () => {
      const isOpen = contactMenu.classList.toggle("open");
      contactToggle.setAttribute("aria-expanded", String(isOpen));
    });

    document.addEventListener("click", (event) => {
      if (!contactToggle.contains(event.target) && !contactMenu.contains(event.target)) {
        contactMenu.classList.remove("open");
        contactToggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* El chatbot vive en /shared/chatbot/kaja-chatbot.js y se monta solo.
     No se duplica aqui ninguna burbuja. */

  const revealItems = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 }
    );

    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("visible"));
  }
}

document.addEventListener("DOMContentLoaded", renderApp);
