import { useEffect, useState } from 'react';

const NAV = [
  { label: 'Inicio', href: '#inicio' },
  { label: 'Modulos', href: '#modulos' },
  { label: 'Como funciona', href: '#como-funciona' },
  { label: 'Tecnologias', href: '#skills' },
  { label: 'Ventajas', href: '#ventajas' },
  { label: 'FAQ', href: '#faq' }
];

const BOTON_WSP = 'https://wa.me/573213775435?text=' + encodeURIComponent('Hola, me interesa KAJA');

/* Burbuja flotante desactivada: el contacto vive en el nav (wsp + correo)
   y la esquina inferior derecha queda para el chatbot.
function BotonWhatsApp() {
  ...
}
*/

const MODULES = [
  {
    icon: 'fa-boxes-stacked',
    title: 'Inventario',
    text: 'Productos, precios, categorias personalizadas y control del stock en un solo lugar.',
    features: ['Catalogo de productos con codigo y categoria', 'Control de stock con alertas de nivel bajo', 'Precios de compra y venta con margen', 'Importacion masiva desde Excel', 'Scanner de codigo de barras']
  },
  {
    icon: 'fa-file-invoice-dollar',
    title: 'Facturacion',
    text: 'Generacion de facturas y vista directa para imprimir desde la pantalla.',
    features: ['Facturas con IVA 19% automatico', 'Multiples metodos de pago', 'Anulacion con devolucion de stock', 'Ticket imprimible', 'Historial por caja y fecha']
  },
  {
    icon: 'fa-chart-column',
    title: 'Reportes por caja',
    text: 'Monitorea movimientos, ventas y reportes del dia por cada caja operativa.',
    features: ['Dashboard con KPIs en tiempo real', 'Ventas por dia y por categoria', 'Top productos mas vendidos', 'Exportacion a Excel', 'Filtros por fecha y cajero']
  },
  {
    icon: 'fa-mobile-screen-button',
    title: 'Acceso web adaptable',
    text: 'Usa el panel desde computador, tablet o movil con una interfaz optimizada.',
    features: ['Diseno responsive', 'PWA instalable', 'Funciona offline parcial', 'Touch-friendly']
  },
  {
    icon: 'fa-user-shield',
    title: 'Usuarios y roles',
    text: 'Control de accesos para administradores, cajeros y perfiles con permisos.',
    features: ['6 roles del sistema', '21 permisos configurables', 'Aislamiento por empresa', 'Planes FREE y PRO con limites']
  },
  {
    icon: 'fa-building',
    title: 'Empresas',
    text: 'Gestion centralizada de datos y configuracion institucional del sistema.',
    features: ['Multi-empresa (tenants)', 'Alta por desarrollador', 'Plan y limites por empresa', 'Auditoria de acciones']
  }
];

const TECHNOLOGIES = [
  { icon: 'fa-react', title: 'React 19', marca: true },
  { icon: 'fa-bolt', title: 'Vite 7' },
  { icon: 'fa-wind', title: 'Tailwind v4' },
  { icon: 'fa-server', title: 'Node 22' },
  { icon: 'fa-route', title: 'Express 5' },
  { icon: 'fa-database', title: 'PostgreSQL' }
];

const ADVANTAGES = [
  {
    icon: 'fa-chart-line',
    title: 'Control visual',
    text: 'Monitorea stock, desempeno y operaciones con informacion clara y rapida.'
  },
  {
    icon: 'fa-shield-halved',
    title: 'Seguridad',
    text: 'Accesos definidos por roles para proteger la informacion y la administracion.'
  },
  {
    icon: 'fa-gears',
    title: 'Escalabilidad',
    text: 'Disenado para acompanar el crecimiento del negocio sin rehacer el sistema.'
  },
  {
    icon: 'fa-headset',
    title: 'Soporte cercano',
    text: 'Contacto directo para resolver dudas y acompasar la operacion del sistema.'
  }
];

const SLIDES = [
  {
    title: 'Panel KAJA',
    subtitle: 'Control central de operacion',
    icon: 'fa-chart-pie',
    items: ['Ventas', 'Inventario', 'Turnos', 'Usuarios'],
    kpis: [
      { label: 'Ventas del dia', value: '$1.248.000', tone: 'blue' },
      { label: 'Facturas', value: '32', tone: 'gold' },
      { label: 'Ticket prom.', value: '$39.000', tone: 'gold' },
      { label: 'Valor inventario', value: '$8.4M', tone: 'red' }
    ]
  },
  {
    title: 'Ventas',
    subtitle: 'Punto de venta y facturacion',
    icon: 'fa-cash-register',
    items: ['Caja', 'Facturas', 'Cajeros', 'Reportes'],
    kpis: [
      { label: 'Total vendido', value: '$4.860.000', tone: 'blue' },
      { label: 'Comprobantes', value: '128', tone: 'gold' },
      { label: 'Cajeros', value: '4', tone: 'blue' },
      { label: 'Crecimiento', value: '+12%', tone: 'green' }
    ]
  },
  {
    title: 'Inventario',
    subtitle: 'Productos y existencias',
    icon: 'fa-boxes-stacked',
    items: ['Productos', 'Categorias', 'Stock', 'Reportes'],
    kpis: [
      { label: 'Productos', value: '486', tone: 'blue' },
      { label: 'Stock critico', value: '14', tone: 'red' },
      { label: 'Entradas mes', value: '320', tone: 'green' },
      { label: 'Salidas mes', value: '298', tone: 'red' }
    ]
  }
];

const TONOS: Record<string, string> = {
  blue: 'text-kaja-blue bg-kaja-blue/10',
  gold: 'text-kaja-yellow bg-kaja-yellow/10',
  red: 'text-red-300 bg-red-400/10',
  green: 'text-emerald-300 bg-emerald-400/10'
};

export function LandingPage() {
  const [slide, setSlide] = useState(0);
  const [menu, setMenu] = useState(false);
  const [moduloActivo, setModuloActivo] = useState<(typeof MODULES)[number] | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 6000);
    return () => window.clearInterval(timer);
  }, []);

  const actual = SLIDES[slide];

  return (
    <div className="min-h-screen">
      {/* NAV */}
      <header className="sticky top-0 z-40 border-b border-slate-800/60 bg-kaja-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <a href="#inicio" className="flex items-center">
            <img
              src="/landing/assets/logo-kaja.png"
              alt="Logo KAJA"
              className="h-14 w-auto drop-shadow-[0_2px_10px_rgba(56,189,248,0.35)]"
            />
          </a>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-slate-300 md:flex">
            {NAV.map((link) => (
              <a key={link.href} href={link.href} className="transition hover:text-kaja-yellow">
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            {/* Contacto directo arriba a la derecha */}
            <a
              href={BOTON_WSP}
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp 321 377 5435"
              title="WhatsApp 321 377 5435"
              className="grid h-11 w-11 place-items-center rounded-full text-2xl text-[#25d366] transition hover:bg-white/5 hover:scale-110"
            >
              <i className="fa-brands fa-whatsapp" aria-hidden="true" />
            </a>
            <a
              href="mailto:jnvillalba98@gmail.com"
              aria-label="Correo jnvillalba98@gmail.com"
              title="jnvillalba98@gmail.com"
              className="grid h-11 w-11 place-items-center rounded-full text-2xl text-kaja-blue transition hover:bg-white/5 hover:scale-110"
            >
              <i className="fa-regular fa-envelope" aria-hidden="true" />
            </a>
            <button
              type="button"
              aria-label="Abrir menu"
              onClick={() => setMenu((v) => !v)}
              className="rounded-md p-2 text-slate-300 hover:bg-white/5 md:hidden"
            >
              <i className={menu ? 'fa-solid fa-xmark' : 'fa-solid fa-bars'} aria-hidden="true" />
            </button>
          </div>
        </div>

        {menu ? (
          <nav className="border-t border-slate-800/60 px-4 py-3 md:hidden">
            {NAV.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenu(false)}
                className="block py-2 text-sm font-semibold text-slate-300 hover:text-kaja-yellow"
              >
                {link.label}
              </a>
            ))}
          </nav>
        ) : null}
      </header>

      {/* HERO */}
      <section id="inicio" className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-2 lg:py-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-kaja-blue/40 bg-kaja-blue/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-kaja-blue">
            <i className="fa-solid fa-bolt" aria-hidden="true" /> Sistema de gestion empresarial
          </span>
          <h1 className="mt-2 text-6xl sm:text-7xl lg:text-8xl">
            <span className="kaja-titulo-animado">KAJA</span>
          </h1>
          <p className="mt-3 font-display text-2xl font-semibold text-kaja-yellow sm:text-3xl">
            Gestiona tu negocio con orden
          </p>
          <p className="mt-4 max-w-xl text-base text-slate-300 sm:text-lg">
            Centraliza inventario, facturacion, usuarios, empresas y reportes en una plataforma clara
            para operar tu negocio con orden.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/panel/"
              className="inline-flex h-12 items-center gap-2 rounded-kaja bg-kaja-yellow px-6 font-bold text-kaja-bg transition hover:bg-kaja-yellow-strong"
            >
              <i className="fa-solid fa-arrow-right-to-bracket" aria-hidden="true" /> Entrar al panel
            </a>
            <a
              href="#modulos"
              className="inline-flex h-12 items-center gap-2 rounded-kaja border border-slate-600/70 px-6 font-semibold text-slate-200 transition hover:border-kaja-blue/60"
            >
              Ver modulos
            </a>
          </div>
        </div>

        {/* Mockup del panel */}
        <div className="kaja-panel overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-kaja-blue/15 text-xs text-kaja-blue">
                <i className={`fa-solid ${actual.icon}`} aria-hidden="true" />
              </span>
              <div>
                <strong className="block text-sm text-white">{actual.title}</strong>
                <small className="block text-[11px] text-slate-500">{actual.subtitle}</small>
              </div>
            </div>
            <span className="rounded-full bg-kaja-yellow/15 px-2 py-0.5 text-[10px] font-bold text-kaja-yellow">
              DEMO
            </span>
          </div>

          <div className="flex gap-2 border-b border-slate-800/80 px-4 py-2">
            {actual.items.map((item, index) => (
              <span
                key={item}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  index === 0 ? 'bg-kaja-blue/15 text-kaja-blue' : 'text-slate-500'
                }`}
              >
                {item}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 p-4">
            {actual.kpis.map((kpi) => (
              <div key={kpi.label} className="rounded-kaja border border-slate-800/80 bg-slate-950/50 p-3">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  {kpi.label}
                </span>
                <strong className={`mt-1 inline-block rounded px-1.5 py-0.5 text-lg ${TONOS[kpi.tone]}`}>
                  {kpi.value}
                </strong>
              </div>
            ))}
          </div>

          <div className="px-4 pb-3">
            <div className="flex h-24 items-end gap-1.5 rounded-kaja border border-slate-800/80 bg-slate-950/40 p-3">
              {[35, 55, 40, 70, 52, 88, 64, 78, 48, 92, 66, 74].map((altura, index) => (
                <span
                  key={index}
                  className="flex-1 rounded-t bg-kaja-yellow/80"
                  style={{ height: `${altura}%` }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 border-t border-slate-800/80 px-4 py-3">
            {SLIDES.map((s, index) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Ver ${s.title}`}
                onClick={() => setSlide(index)}
                className={`h-1.5 rounded-full transition-all ${
                  index === slide ? 'w-6 bg-kaja-yellow' : 'w-2 bg-slate-600'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* MODULOS */}
      <section id="modulos" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Modulos</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">
            Todo lo que necesitas para operar con orden
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((modulo) => (
            <button
              key={modulo.title}
              type="button"
              onClick={() => setModuloActivo(modulo)}
              className="kaja-panel group p-5 text-left transition hover:-translate-y-1 hover:border-kaja-blue/60"
            >
              <span className="grid h-11 w-11 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
                <i className={`fa-solid ${modulo.icon}`} aria-hidden="true" />
              </span>
              <h3 className="mt-3 text-lg font-semibold text-white">{modulo.title}</h3>
              <p className="mt-1 text-sm text-slate-400">{modulo.text}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-kaja-blue opacity-0 transition group-hover:opacity-100">
                Ver mas <i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* TECNOLOGIAS */}
      <section id="skills" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Stack</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">Tecnologias implementadas</h2>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {TECHNOLOGIES.map((tech) => (
            <div key={tech.title} className="kaja-panel flex flex-col items-center gap-2 p-4 text-center">
              <i className={`${tech.marca ? 'fa-brands' : 'fa-solid'} ${tech.icon} text-2xl text-kaja-yellow`} aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-200">{tech.title}</span>
            </div>
          ))}
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section id="como-funciona" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Proceso</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">Como funciona KAJA</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { n: '1', titulo: 'Valida tu empresa', texto: 'El desarrollador crea la empresa y su administrador inicial.' },
            { n: '2', titulo: 'Configura tu catalogo', texto: 'Carga productos, categorias y usuarios con permisos.' },
            { n: '3', titulo: 'Opera y controla', texto: 'Vende, factura y monitorea todo desde el dashboard.' }
          ].map((p) => (
            <div key={p.n} className="kaja-panel p-6 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-kaja-yellow text-lg font-bold text-kaja-bg">{p.n}</span>
              <h3 className="mt-3 text-lg font-semibold text-white">{p.titulo}</h3>
              <p className="mt-1 text-sm text-slate-400">{p.texto}</p>
            </div>
          ))}
        </div>
      </section>

      {/* VENTAJAS */}
      <section id="ventajas" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Ventajas</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">
            KAJA esta pensado para crecer contigo
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400">
            Un sistema practico, ordenado y listo para gestionar inventario, ventas y operaciones diarias
            sin complicaciones.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ADVANTAGES.map((ventaja) => (
            <article key={ventaja.title} className="kaja-panel p-5">
              <i className={`fa-solid ${ventaja.icon} text-xl text-kaja-blue`} aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold text-white">{ventaja.title}</h3>
              <p className="mt-1 text-sm text-slate-400">{ventaja.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* CONTACTO */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="kaja-panel bg-gradient-to-r from-kaja-blue/12 to-kaja-yellow/10 p-8 text-center">
          <h2 className="font-display text-3xl font-semibold text-white">Empieza a operar con KAJA</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-300">
            Contactanos para conocer como KAJA se adapta a tu empresa.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a
              href={BOTON_WSP}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-kaja bg-[#25d366] px-5 font-bold text-white transition hover:bg-[#20bd5a]"
            >
              <i className="fa-brands fa-whatsapp" aria-hidden="true" /> 321 377 5435
            </a>
            <a
              href="mailto:jnvillalba98@gmail.com"
              className="inline-flex h-11 items-center gap-2 rounded-kaja border border-slate-600/70 px-5 font-semibold text-slate-200 hover:border-kaja-blue/60"
            >
              <i className="fa-regular fa-envelope" aria-hidden="true" /> jnvillalba98@gmail.com
            </a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">FAQ</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">Preguntas frecuentes</h2>
        </div>
        <div className="mx-auto max-w-3xl space-y-3">
          {[
            { q: '¿KAJA funciona en la nube o en mi servidor?', a: 'Ambas. Puedes usarlo en la nube (Supabase + Vercel) o instalarlo en tu propio servidor con Docker o un VPS.' },
            { q: '¿Puedo tener varias empresas?', a: 'Si. El desarrollador crea cada empresa y su administrador; cada una opera aislada con sus propios datos.' },
            { q: '¿Qué incluye el plan FREE?', a: 'Hasta 3 usuarios, 50 productos activos y reportes básicos. El plan PRO desbloquea turnos, exportaciones y más.' },
            { q: '¿Se pueden importar productos desde Excel?', a: 'Si. El panel acepta archivos .xlsx con columnas codigo, nombre, precio y stock; crea categorías automáticamente.' },
            { q: '¿Hay soporte?', a: 'Contacto directo por WhatsApp (321 377 5435) o correo jnvillalba98@gmail.com.' }
          ].map((item, i) => (
            <details key={i} className="kaja-panel group p-4 open:border-kaja-blue/60">
              <summary className="flex cursor-pointer items-center justify-between text-sm font-semibold text-white">
                {item.q}
                <i className="fa-solid fa-chevron-down text-slate-500 transition group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-3 text-sm text-slate-400">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* MODAL DE MODULO */}
      {moduloActivo ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setModuloActivo(null)}
        >
          <div
            className="kaja-panel w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
                  <i className={`fa-solid ${moduloActivo.icon}`} aria-hidden="true" />
                </span>
                <h3 className="text-xl font-semibold text-white">{moduloActivo.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setModuloActivo(null)}
                className="grid h-9 w-9 place-items-center rounded-full text-slate-400 hover:bg-white/5 hover:text-white"
                aria-label="Cerrar"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm text-slate-300">{moduloActivo.text}</p>
            <ul className="mt-4 space-y-2">
              {moduloActivo.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-300">
                  <i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" />
                  {f}
                </li>
              ))}
            </ul>
            <div className="mt-6 flex gap-3">
              <a
                href="/panel/"
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-kaja bg-kaja-yellow font-bold text-kaja-bg hover:bg-kaja-yellow-strong"
              >
                <i className="fa-solid fa-arrow-right-to-bracket" aria-hidden="true" /> Probar en el panel
              </a>
              <button
                type="button"
                onClick={() => setModuloActivo(null)}
                className="inline-flex h-11 items-center justify-center rounded-kaja border border-slate-600/70 px-4 text-sm font-semibold text-slate-200 hover:border-kaja-blue/60"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <footer className="border-t border-slate-800/60 px-4 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>KAJA &middot; Sistema de gestion empresarial</span>
          <span>
            <a href={BOTON_WSP} target="_blank" rel="noreferrer" className="transition hover:text-kaja-yellow">
              WhatsApp 321 377 5435
            </a>
            {' '}&middot;{' '}
            <a href="mailto:jnvillalba98@gmail.com" className="transition hover:text-kaja-yellow">
              jnvillalba98@gmail.com
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
