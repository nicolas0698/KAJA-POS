import { useEffect, useState } from 'react';
import { DashboardScreen, PosScreen, InventoryScreen, InvoiceScreen } from './AppScreens';

const NAV = [
  { label: 'Inicio', href: '#inicio' },
  { label: 'Módulos', href: '#modulos' },
  { label: 'Calculadora', href: '#calculadora' },
  { label: 'Roles', href: '#roles' },
  { label: 'Planes', href: '#planes' },
  { label: 'Pantallas', href: '#pantallas' },
  { label: 'FAQ', href: '#faq' }
];

const BOTON_WSP = 'https://wa.me/573213775435?text=' + encodeURIComponent('Hola, me interesa KAJA');

/* Burbuja flotante desactivada: el contacto vive en el nav (wsp + correo)
   y la esquina inferior derecha queda para el chatbot.
function BotonWhatsApp() {
  ...
}
*/

const SCREENS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    badge: 'En vivo',
    icon: 'fa-chart-pie',
    desc: 'Métricas, ventas por día y utilidades en tiempo real',
    component: DashboardScreen
  },
  {
    id: 'pos',
    label: 'Punto de Venta',
    badge: 'POS & Caja',
    icon: 'fa-cash-register',
    desc: 'Búsqueda, escáner, carrito y múltiples medios de pago',
    component: PosScreen
  },
  {
    id: 'inventario',
    label: 'Inventario',
    badge: 'Control Stock',
    icon: 'fa-boxes-stacked',
    desc: 'Alertas de nivel crítico, precios y márgenes comerciales',
    component: InventoryScreen
  },
  {
    id: 'factura',
    label: 'Factura DIAN',
    badge: 'Ticket Fiscal',
    icon: 'fa-receipt',
    desc: 'Ticket térmico, cálculo automático de IVA (19%) y CUFE',
    component: InvoiceScreen
  }
];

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

export function LandingPage() {
  const [heroSlide, setHeroSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [menu, setMenu] = useState(false);
  const [moduloActivo, setModuloActivo] = useState<(typeof MODULES)[number] | null>(null);

  // Calculadora interactiva de ahorro
  const [ventasDia, setVentasDia] = useState(65);
  const [productosCount, setProductosCount] = useState(150);

  // Tab de vista previa detallada
  const [previewTab, setPreviewTab] = useState<'dashboard' | 'pos' | 'inventario' | 'factura'>('dashboard');

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setHeroSlide((s) => (s + 1) % SCREENS.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  // actual ya no se usa (mockup reemplazado por slider de imagenes reales)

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
      <section id="inicio" className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-2 lg:py-20 kaja-fade-in">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-kaja-blue/40 bg-kaja-blue/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-kaja-blue">
            <i className="fa-solid fa-bolt" aria-hidden="true" /> Sistema de gestion empresarial
          </span>
          <h1 className="mt-2 text-6xl sm:text-7xl lg:text-8xl">
            <span className="kaja-titulo-animado">KAJA</span>
          </h1>
          <p className="mt-3 font-display text-2xl font-semibold text-kaja-yellow sm:text-3xl">
            Gestiona tu negocio con orden y control
          </p>
          <p className="mt-4 max-w-xl text-base text-slate-300 sm:text-lg">
            Vende mas rapido, evita quiebres de stock y toma decisiones con reportes claros.
            Diseñado para comercios y distribuidores que quieren operar con orden.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/panel/"
              className="inline-flex h-12 items-center gap-2 rounded-kaja bg-kaja-yellow px-6 font-bold text-kaja-bg transition hover:bg-kaja-yellow-strong shadow-[0_4px_18px_rgba(250,204,21,0.25)] hover:shadow-[0_6px_24px_rgba(250,204,21,0.4)]"
            >
              <i className="fa-solid fa-arrow-right-to-bracket" aria-hidden="true" /> Entrar al panel
            </a>
            <a
              href="#modulos"
              className="inline-flex h-12 items-center gap-2 rounded-kaja border border-slate-600/70 bg-slate-900/40 px-6 font-semibold text-slate-200 transition hover:border-kaja-blue/60 hover:text-white"
            >
              Ver modulos
            </a>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-6 border-t border-slate-800/80 pt-6 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-circle-check text-emerald-400" aria-hidden="true" />
              <span>Multi-empresa (Tenants)</span>
            </div>
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-shield-halved text-kaja-blue" aria-hidden="true" />
              <span>6 Roles & Permisos</span>
            </div>
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-cloud text-kaja-yellow" aria-hidden="true" />
              <span>Acceso en la nube</span>
            </div>
          </div>
        </div>

        {/* Slider interactivo con pantallas reales de la app */}
        <div className="relative group">
          {/* Ambient glow behind preview */}
          <div className="absolute -inset-2 rounded-2xl bg-gradient-to-r from-kaja-blue/20 via-kaja-yellow/15 to-emerald-500/20 blur-xl opacity-60 transition duration-700 group-hover:opacity-90 pointer-events-none" />

          {/* Floating badge 1: Stock en tiempo real */}
          <div className="hidden sm:flex absolute -top-4 -left-4 z-20 items-center gap-2 rounded-full border border-emerald-500/40 bg-slate-900/90 px-3.5 py-1.5 shadow-xl backdrop-blur-md kaja-float">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span className="text-xs font-semibold text-slate-200">Stock sincronizado</span>
            <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">En vivo</span>
          </div>

          {/* Floating badge 2: Facturación DIAN / Ventas */}
          <div className="hidden sm:flex absolute -bottom-4 -right-3 z-20 items-center gap-2 rounded-full border border-kaja-yellow/40 bg-slate-900/90 px-3.5 py-1.5 shadow-xl backdrop-blur-md kaja-float-delayed">
            <i className="fa-solid fa-receipt text-kaja-yellow text-xs" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-200">Facturación & IVA</span>
            <span className="rounded bg-kaja-yellow/20 px-1.5 py-0.5 text-[10px] font-bold text-kaja-yellow">19% Auto</span>
          </div>

          {/* Pestañas de pantallas arriba del marco */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 no-scrollbar">
            {SCREENS.map((screen, idx) => (
              <button
                key={screen.id}
                type="button"
                onClick={() => setHeroSlide(idx)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  heroSlide === idx
                    ? 'bg-kaja-blue text-slate-950 shadow-[0_0_15px_rgba(56,189,248,0.35)] scale-102 font-black'
                    : 'bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <i className={`fa-solid ${screen.icon} text-xs`} />
                <span>{screen.label}</span>
              </button>
            ))}
          </div>

          <div
            className="relative overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl backdrop-blur-xl"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
          >
            {/* Window title bar mockup */}
            <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/90 px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
              </div>
              <div className="flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950/70 px-3 py-0.5 text-[11px] font-medium text-slate-400">
                <i className="fa-solid fa-lock text-[10px] text-emerald-400" aria-hidden="true" />
                <span>app.kaja.com/panel · {SCREENS[heroSlide].label}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPaused(!isPaused)}
                  title={isPaused ? "Reanudar rotación" : "Pausar rotación"}
                  className="text-slate-400 hover:text-kaja-yellow text-xs transition"
                >
                  <i className={`fa-solid ${isPaused ? 'fa-play text-emerald-400' : 'fa-pause'}`} />
                </button>
                <span className="text-[10px] font-bold text-slate-500">v2.0</span>
              </div>
            </div>

            {/* Pantallas reales activas */}
            <div className="relative aspect-[16/11] sm:aspect-[16/10] w-full bg-slate-950 overflow-hidden">
              {SCREENS.map((screen, idx) => {
                const ScreenComp = screen.component;
                const isActive = heroSlide === idx;
                return (
                  <div
                    key={screen.id}
                    className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${
                      isActive ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none z-0'
                    }`}
                  >
                    <ScreenComp />
                  </div>
                );
              })}

              {/* Controles de navegación laterales < y > */}
              <button
                type="button"
                onClick={() => setHeroSlide((s) => (s - 1 + SCREENS.length) % SCREENS.length)}
                aria-label="Pantalla anterior"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 grid h-8 w-8 place-items-center rounded-full bg-slate-950/80 border border-slate-700/80 text-white hover:bg-kaja-blue hover:text-slate-950 hover:border-kaja-blue transition shadow-lg"
              >
                <i className="fa-solid fa-chevron-left text-xs" />
              </button>
              <button
                type="button"
                onClick={() => setHeroSlide((s) => (s + 1) % SCREENS.length)}
                aria-label="Pantalla siguiente"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 grid h-8 w-8 place-items-center rounded-full bg-slate-950/80 border border-slate-700/80 text-white hover:bg-kaja-blue hover:text-slate-950 hover:border-kaja-blue transition shadow-lg"
              >
                <i className="fa-solid fa-chevron-right text-xs" />
              </button>
            </div>

            {/* Footer mockup con temporizador e indicadores */}
            <div className="flex items-center justify-between border-t border-slate-800/80 bg-slate-900/60 px-4 py-2">
              <span className="text-[10px] text-slate-400">
                {isPaused ? '⏸ Pausado (mueve el mouse fuera para continuar)' : '▶ Rotación en vivo cada 5s'}
              </span>
              <div className="flex items-center gap-1.5">
                {SCREENS.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-label={`Ver ${SCREENS[index].label}`}
                    onClick={() => setHeroSlide(index)}
                    className={`h-1.5 rounded-full transition-all ${
                      index === heroSlide ? 'w-6 bg-kaja-yellow' : 'w-2 bg-slate-600 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PROBLEMA -> SOLUCION */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="kaja-panel p-6">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-red-300">El problema</span>
            <h2 className="mt-2 font-display text-2xl font-semibold text-white">¿Te suena familiar?</h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              <li className="flex items-start gap-2"><i className="fa-solid fa-xmark mt-0.5 text-red-300" aria-hidden="true" /> Inventario desordenado y mermas sin control</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-xmark mt-0.5 text-red-300" aria-hidden="true" /> Cierres de caja lentos y sin trazabilidad</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-xmark mt-0.5 text-red-300" aria-hidden="true" /> Sin reportes confiables para decidir</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-xmark mt-0.5 text-red-300" aria-hidden="true" /> Accesos sin control por rol</li>
            </ul>
          </div>
          <div className="kaja-panel border-kaja-blue/40 p-6">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">La solucion</span>
            <h2 className="mt-2 font-display text-2xl font-semibold text-white">KAJA unifica tu operacion</h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Inventario y alertas de stock en tiempo real</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Ventas rapidas con facturacion e IVA automatico</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Reportes, top productos y exportacion a Excel</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Roles y permisos por usuario y empresa</li>
            </ul>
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
              className="kaja-card-interactive group relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/40 p-5 text-left backdrop-blur-sm"
            >
              <div>
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-kaja-blue/20 to-kaja-blue/5 border border-kaja-blue/25 text-kaja-blue transition-transform duration-300 group-hover:scale-110 group-hover:border-kaja-blue/50">
                  <i className={`fa-solid ${modulo.icon} text-lg`} aria-hidden="true" />
                </span>
                <h3 className="mt-3.5 text-lg font-bold text-white group-hover:text-kaja-blue transition-colors">
                  {modulo.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{modulo.text}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-800/60 pt-3">
                <span className="text-[11px] font-semibold text-slate-500">Módulo integrado</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-kaja-yellow transition-transform duration-300 group-hover:translate-x-1">
                  Ver detalles <i className="fa-solid fa-arrow-right text-[10px]" aria-hidden="true" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* BENEFICIOS POR ROL */}
      <section id="roles" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Roles</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">Cada quien ve lo que necesita</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400">
            Permisos configurables por rol para proteger la informacion y agilizar la operacion.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: 'fa-user-tie', titulo: 'Administrador', texto: 'Configura la empresa, usuarios, productos y revisa reportes y auditoria.' },
            { icon: 'fa-cash-register', titulo: 'Cajero', texto: 'Vende rapido, consulta stock y cierra turnos desde el POS.' },
            { icon: 'fa-boxes-stacked', titulo: 'Inventario', texto: 'Gestiona productos, categorias y alertas de stock critico.' },
            { icon: 'fa-pen-to-square', titulo: 'Editor', texto: 'Edita catalogo, ventas y reportes sin acceder a empresas.' },
            { icon: 'fa-code', titulo: 'Desarrollador', texto: 'Administra empresas, planes y configuracion de plataforma.' },
            { icon: 'fa-eye', titulo: 'Invitado', texto: 'Consulta en modo lectura sin modificar datos.' }
          ].map((r) => (
            <article key={r.titulo} className="kaja-panel p-5">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
                <i className={`fa-solid ${r.icon}`} aria-hidden="true" />
              </span>
              <h3 className="mt-3 text-base font-semibold text-white">{r.titulo}</h3>
              <p className="mt-1 text-sm text-slate-400">{r.texto}</p>
            </article>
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

      {/* CALCULADORA INTERACTIVA DE AHORRO Y ROI */}
      <section id="calculadora" className="mx-auto max-w-6xl px-4 py-14">
        <div className="kaja-panel border-kaja-blue/40 bg-gradient-to-b from-slate-900/90 to-slate-950/90 p-6 sm:p-10 shadow-[0_8px_32px_rgba(56,189,248,0.08)]">
          <div className="mb-8 text-center">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">
              Diagnóstico en tiempo real
            </span>
            <h2 className="mt-2 font-display text-3xl font-semibold text-white sm:text-4xl">
              Calcula cuánto tiempo y dinero ahorras con KAJA
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400">
              Ajusta el volumen diario de tu negocio para estimar el impacto en horas de cuadre y control de stock.
            </p>
          </div>

          <div className="grid gap-8 lg:grid-cols-12 items-center">
            {/* Controles / Sliders */}
            <div className="lg:col-span-7 space-y-6">
              <div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-bold text-white flex items-center gap-2">
                    <i className="fa-solid fa-cash-register text-kaja-yellow" /> Ventas promedio al día:
                  </span>
                  <span className="font-mono text-base font-black text-kaja-yellow bg-kaja-yellow/10 border border-kaja-yellow/30 px-2.5 py-0.5 rounded-lg">
                    {ventasDia} ventas/día
                  </span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="400"
                  step="5"
                  value={ventasDia}
                  onChange={(e) => setVentasDia(Number(e.target.value))}
                  className="w-full accent-kaja-yellow cursor-pointer h-2 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                  <span>10 (Comercio pequeño)</span>
                  <span>150 (Mediano)</span>
                  <span>400+ (Alto flujo)</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-bold text-white flex items-center gap-2">
                    <i className="fa-solid fa-boxes-stacked text-kaja-blue" /> Productos activos en catálogo:
                  </span>
                  <span className="font-mono text-base font-black text-kaja-blue bg-kaja-blue/10 border border-kaja-blue/30 px-2.5 py-0.5 rounded-lg">
                    {productosCount} referencias
                  </span>
                </div>
                <input
                  type="range"
                  min="20"
                  max="1500"
                  step="20"
                  value={productosCount}
                  onChange={(e) => setProductosCount(Number(e.target.value))}
                  className="w-full accent-kaja-blue cursor-pointer h-2 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                  <span>20 productos</span>
                  <span>500 productos</span>
                  <span>1.500+ referencias</span>
                </div>
              </div>
            </div>

            {/* Resultados / Métricas calculadas */}
            <div className="lg:col-span-5 rounded-xl border border-slate-700/80 bg-slate-950/80 p-5 space-y-4">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Tiempo ahorrado en cuadres y cierre
                </span>
                <div className="text-2xl sm:text-3xl font-black text-emerald-400 mt-0.5">
                  ~{Math.round(ventasDia * 0.12 + 10)} horas / mes
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Cierres de turno automáticos y cálculo de base sin hojas de papel.
                </p>
              </div>

              <div className="border-t border-slate-800/80 pt-3">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Pérdidas y quiebres prevenidos
                </span>
                <div className="text-xl sm:text-2xl font-black text-kaja-yellow mt-0.5">
                  ~${Math.round(ventasDia * 30 * 650).toLocaleString('es-CO')} COP / mes
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Alertas tempranas de stock mínimo y control de mermas por producto.
                </p>
              </div>

              <div className="border-t border-slate-800/80 pt-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Plan recomendado:</span>
                  <strong className="text-sm font-black text-white">
                    {productosCount > 50 || ventasDia > 60 ? 'Plan PRO (Ilimitado)' : 'Plan FREE (Inicial)'}
                  </strong>
                </div>
                <a
                  href="/panel/"
                  className="rounded-kaja bg-kaja-yellow px-4 py-2 text-xs font-bold text-slate-950 hover:bg-kaja-yellow-strong transition shadow-sm"
                >
                  Probar ahora
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PLANES */}
      <section id="planes" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Planes</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">Elige el plan que se adapta a ti</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400">
            Empieza con FREE y escala a PRO cuando tu operacion lo requiera.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="kaja-panel p-6">
            <h3 className="text-xl font-semibold text-white">FREE</h3>
            <p className="mt-1 text-sm text-slate-400">Para empezar a operar con orden.</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Hasta 3 usuarios</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Hasta 50 productos activos</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Reportes basicos</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-blue" aria-hidden="true" /> Inventario y ventas</li>
            </ul>
          </div>
          <div className="kaja-panel border-kaja-yellow/40 bg-kaja-yellow/5 p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-semibold text-white">PRO</h3>
              <span className="rounded-full bg-kaja-yellow/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kaja-yellow">Recomendado</span>
            </div>
            <p className="mt-1 text-sm text-slate-400">Para negocios que quieren escalar.</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-yellow" aria-hidden="true" /> Usuarios ilimitados (segun plan)</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-yellow" aria-hidden="true" /> Productos ilimitados</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-yellow" aria-hidden="true" /> Turnos y exportaciones</li>
              <li className="flex items-start gap-2"><i className="fa-solid fa-check mt-0.5 text-kaja-yellow" aria-hidden="true" /> Soporte prioritario</li>
            </ul>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">
          La disponibilidad puede variar segun tu plan y configuracion. Contactanos para mas detalles.
        </p>
      </section>

      {/* VISTA PREVIA DETALLADA / PANTALLAS */}
      <section id="pantallas" className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Demostración interactiva</span>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">Así opera KAJA en vivo</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400">
            Explora las pantallas reales del sistema con datos de ejemplo navegables.
          </p>

          <div className="mt-5 inline-flex flex-wrap justify-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-1.5 backdrop-blur-md">
            {[
              { id: 'dashboard', label: 'Dashboard & Reportes', icon: 'fa-chart-pie' },
              { id: 'pos', label: 'Punto de Venta (POS)', icon: 'fa-cash-register' },
              { id: 'inventario', label: 'Inventario & Stock', icon: 'fa-boxes-stacked' },
              { id: 'factura', label: 'Factura Fiscal DIAN', icon: 'fa-receipt' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPreviewTab(tab.id as any)}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition-all flex items-center gap-2 ${
                  previewTab === tab.id
                    ? 'bg-kaja-yellow text-slate-950 font-black shadow-md scale-102'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <i className={`fa-solid ${tab.icon}`} />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl overflow-hidden p-2 sm:p-5">
          <div className="h-[360px] sm:h-[440px] w-full">
            {previewTab === 'dashboard' ? (
              <DashboardScreen />
            ) : previewTab === 'pos' ? (
              <PosScreen />
            ) : previewTab === 'inventario' ? (
              <InventoryScreen />
            ) : (
              <InvoiceScreen />
            )}
          </div>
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
              href="/panel/"
              className="inline-flex h-11 items-center gap-2 rounded-kaja bg-kaja-yellow px-5 font-bold text-kaja-bg transition hover:bg-kaja-yellow-strong"
            >
              <i className="fa-solid fa-arrow-right-to-bracket" aria-hidden="true" /> Entrar al panel
            </a>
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
            { q: '¿Hay soporte?', a: 'Contacto directo por WhatsApp (321 377 5435) o correo jnvillalba98@gmail.com.' },
            { q: '¿Cómo recupero mi contraseña?', a: 'Desde la pantalla de login con "Olvidé mi contraseña", o contactando al administrador de tu empresa.' }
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
              <button
                type="button"
                onClick={() => setModuloActivo(null)}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-kaja bg-kaja-yellow font-bold text-kaja-bg hover:bg-kaja-yellow-strong"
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
