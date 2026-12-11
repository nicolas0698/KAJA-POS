import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../store/auth';
import { cn, Modal, Button, useToast } from '../components/ui';
import { NotificationsBell } from '../components/NotificationsBell';
import { api } from '../../lib/api';
import { initials } from '../../lib/format';
import { listarPendientes } from '../../lib/offline/cola';

export type Section =
  | 'dashboard'
  | 'ventas'
  | 'reporte-facturas'
  | 'mesas'
  | 'inventario'
  | 'ajuste-inventario'
  | 'compras'
  | 'turnos'
  | 'cierres-caja'
  | 'empresas'
  | 'usuarios'
  | 'roles'
  | 'developer';

export const SECTION_META: Record<Section, { titulo: string; subtitulo: string; topbar: boolean }> = {
  dashboard: {
    titulo: 'Dashboard',
    subtitulo: 'Control central de operacion, seguridad y negocio',
    topbar: true
  },
  ventas: {
    titulo: 'Punto de venta',
    subtitulo: 'Venta rapida, reporte diario y cierres de caja',
    topbar: false
  },
  'reporte-facturas': {
    titulo: 'Reporte de facturas',
    subtitulo: 'Consulta por rango con filtros, orden y paginacion en el servidor',
    topbar: false
  },
  mesas: {
    titulo: 'Mesas / Preventa',
    subtitulo: 'Facturas de preventa por mesa (hasta 12), editables antes de cerrar',
    topbar: false
  },
  inventario: {
    titulo: 'Inventario',
    subtitulo: 'Productos registrados en la empresa',
    topbar: false
  },
  'ajuste-inventario': {
    titulo: 'Ajuste de inventario',
    subtitulo: 'Aumentar o descontar stock de un producto específico',
    topbar: false
  },
  compras: {
    titulo: 'Factura de compra',
    subtitulo: 'Agrega factura de proveedor, aumenta inventario y notifica al cajero',
    topbar: false
  },
  turnos: {
    titulo: 'Turnos',
    subtitulo: 'Gestion de turnos del equipo',
    topbar: false
  },
  'cierres-caja': {
    titulo: 'Cierres de caja',
    subtitulo: 'Historial de cierres diarios y arqueos con todas las ventas del día',
    topbar: false
  },
  empresas: { titulo: 'Empresas', subtitulo: 'Gestion de companias', topbar: false },
  usuarios: { titulo: 'Usuarios', subtitulo: 'Accesos y permisos del sistema', topbar: false },
  roles: { titulo: 'Roles', subtitulo: 'Permisos por perfil', topbar: false },
  developer: {
    titulo: 'Desarrollador web',
    subtitulo: 'Acceso total y configuracion avanzada',
    topbar: false
  }
};

interface MenuLink {
  section: Section;
  icono: string;
  texto: string;
  /** P1.8: la entrada solo se muestra si el usuario tiene este permiso
     (el backend ya rechaza la accion; aqui se oculta tambien el acceso).
     Puede ser una lista; basta con tener uno. */
  permiso?: string | string[];
  /** Modulo de empresa que debe estar habilitado (controlado por el desarrollador). */
  modulo?: string;
  /** Si es true, solo el desarrollador lo ve. */
  soloDev?: boolean;
}

const GRUPOS: Array<{ titulo: string; items: MenuLink[] }> = [
  {
    titulo: 'Operacion',
    items: [
      { section: 'dashboard', icono: 'fa-chart-pie', texto: 'Dashboard', permiso: 'REPORTE_VER', modulo: 'dashboard' },
      { section: 'ventas', icono: 'fa-cash-register', texto: 'Ventas', permiso: 'VENTA_CREAR', modulo: 'ventas' },
      { section: 'reporte-facturas', icono: 'fa-file-invoice', texto: 'Reporte de facturas', permiso: 'VENTA_VER', modulo: 'reporte_facturas' },
      { section: 'mesas', icono: 'fa-utensils', texto: 'Mesas / Preventa', permiso: 'PREVENTA_VER', modulo: 'mesas' },
      { section: 'inventario', icono: 'fa-boxes-stacked', texto: 'Inventario', permiso: 'PRODUCTO_VER', modulo: 'inventario' },
      { section: 'ajuste-inventario', icono: 'fa-sliders', texto: 'Ajuste de inventario', permiso: 'INVENTARIO_AJUSTAR', modulo: 'ajuste_inventario' },
      { section: 'compras', icono: 'fa-file-invoice-dollar', texto: 'Factura de compra', permiso: 'COMPRA_VER', modulo: 'compras' },
      { section: 'turnos', icono: 'fa-calendar-days', texto: 'Turnos', permiso: 'TURNO_GESTIONAR', modulo: 'turnos' },
      { section: 'cierres-caja', icono: 'fa-lock', texto: 'Cierres de caja', permiso: 'VENTA_VER', modulo: 'cierres_caja' }
    ]
  },
  {
    titulo: 'Administración',
    items: [
      { section: 'empresas', icono: 'fa-building', texto: 'Empresas', permiso: 'EMPRESA_VER', soloDev: true },
      { section: 'usuarios', icono: 'fa-users', texto: 'Usuarios', permiso: 'USUARIO_VER', modulo: 'usuarios' },
      { section: 'roles', icono: 'fa-user-shield', texto: 'Roles', permiso: 'USUARIO_VER', modulo: 'roles' }
    ]
  },
  {
    titulo: 'Sistema',
    items: [{ section: 'developer', icono: 'fa-code', texto: 'Desarrollador web' }]
  }
];

const GUEST_LINKS: MenuLink[] = [
  { section: 'dashboard', icono: 'fa-chart-pie', texto: 'Dashboard' },
  { section: 'inventario', icono: 'fa-boxes-stacked', texto: 'Inventario' }
];

export function Shell({
  section,
  onNavigate,
  children
}: {
  section: Section;
  onNavigate: (section: Section) => void;
  children: ReactNode;
}) {
  const { user, empresa, role, isGuest, isPro, isDeveloper, logout, simulatePro, can } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mfaOpen, setMfaOpen] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaOtpauth, setMfaOtpauth] = useState('');
  const [mfaRecovery, setMfaRecovery] = useState<string[]>([]);
  const menuRef = useRef<HTMLUListElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  /* INDICADOR DE CONEXION: el cajero debe ver de un vistazo si esta vendiendo
     online o si las ventas se estan guardando en la cola local. */
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [pendientesCola, setPendientesCola] = useState(0);

  useEffect(() => {
    const actualizar = () => setEnLinea(typeof navigator === 'undefined' ? true : navigator.onLine);
    const refrescarCola = async () => {
      try {
        const pendientes = await listarPendientes();
        setPendientesCola(pendientes.filter((v) => v.estado === 'PENDIENTE').length);
      } catch {
        // IndexedDB no disponible: sin indicador de cola.
      }
    };
    window.addEventListener('online', actualizar);
    window.addEventListener('offline', actualizar);
    window.addEventListener('kaja:cola-cambiada', refrescarCola);
    window.addEventListener('kaja:sync-estado', refrescarCola);
    void refrescarCola();
    return () => {
      window.removeEventListener('online', actualizar);
      window.removeEventListener('offline', actualizar);
      window.removeEventListener('kaja:cola-cambiada', refrescarCola);
      window.removeEventListener('kaja:sync-estado', refrescarCola);
    };
  }, []);

  const mfaStatus = useQuery({
    queryKey: ['mfa', 'status'],
    queryFn: api.auth.mfaStatus,
    enabled: !isGuest
  });
  const mfaSetupMut = useMutation({
    mutationFn: api.auth.mfaSetup,
    onSuccess: (data) => {
      setMfaSecret(data.secret);
      setMfaOtpauth(data.otpauth_url);
      setMfaRecovery([]);
      toast.ok('Escanea el código y verifica para activar.');
    },
    onError: () => toast.error('No se pudo iniciar MFA.')
  });
  const mfaVerifyMut = useMutation({
    mutationFn: (code: string) => api.auth.mfaVerify(code),
    onSuccess: (data) => {
      setMfaRecovery(data.recovery_codes || []);
      setMfaCode('');
      queryClient.invalidateQueries({ queryKey: ['mfa', 'status'] });
      toast.ok('MFA activado.');
    },
    onError: () => toast.error('Código inválido.')
  });
  const mfaDisableMut = useMutation({
    mutationFn: (code: string) => api.auth.mfaDisable(code),
    onSuccess: () => {
      setMfaSecret('');
      setMfaOtpauth('');
      setMfaRecovery([]);
      setMfaCode('');
      queryClient.invalidateQueries({ queryKey: ['mfa', 'status'] });
      toast.ok('MFA desactivado.');
    },
    onError: () => toast.error('Código inválido.')
  });

  const meta = SECTION_META[section];
  const empresaLabel = empresa?.nombre || empresa?.nit || (isGuest ? 'Modo invitado' : 'Empresa activa');
  /* El desarrollador simula PRO cuando tiene una empresa asignada con plan PRO
     pero originalmente no tenía empresa (empresa_id null en su sesión). */
  const simulandoPro = isDeveloper && isPro && empresa !== null;
  const usuarioLabel = isGuest ? 'Invitado' : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  /* P1.8: el menu respeta los permisos del rol. Sin esto un CAJERO veia
     entradas (Empresas, Usuarios, Desarrollador) que el backend le iba a
     rechazar igualmente. El grupo queda oculto si todos sus items
     quedan fuera. */
  const moduloEmpresaHabilitado = (clave?: string) => {
    if (!clave) return true;
    if (isDeveloper) return true;
    const modulos = (empresa as any)?.modulos;
    if (modulos == null) return true; // compat: null = todo habilitado
    if (Array.isArray(modulos)) return modulos.includes(clave);
    if (typeof modulos === 'object') {
      if (!Object.prototype.hasOwnProperty.call(modulos, clave)) return true;
      return Boolean((modulos as any)[clave]);
    }
    return true;
  };

  const grupos = useMemo(() => {
    if (isGuest) return [{ titulo: 'Consulta', items: GUEST_LINKS }];
    return GRUPOS.map((grupo) => ({
      titulo: grupo.titulo,
      items: grupo.items.filter((item) => {
        if (item.section === 'developer') return isDeveloper;
        if (item.soloDev) return isDeveloper;
        if (item.modulo && !moduloEmpresaHabilitado(item.modulo)) return false;
        if (!item.permiso) return true;
        return Array.isArray(item.permiso)
          ? item.permiso.some((permiso) => can(permiso))
          : can(item.permiso);
      })
    })).filter((grupo) => grupo.items.length > 0);
  }, [isGuest, isDeveloper, can, empresa]);

  /* Navegacion con flechas dentro del menu, igual que el legacy. */
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('.menu-item'));
    const handlers: Array<{ el: HTMLButtonElement; fn: (event: KeyboardEvent) => void }> = [];

    buttons.forEach((button, index) => {
      const fn = (event: KeyboardEvent) => {
        let destino: HTMLButtonElement | null = null;
        if (event.key === 'ArrowDown') destino = buttons[(index + 1) % buttons.length];
        if (event.key === 'ArrowUp') destino = buttons[(index - 1 + buttons.length) % buttons.length];
        if (event.key === 'Home') destino = buttons[0];
        if (event.key === 'End') destino = buttons[buttons.length - 1];
        if (!destino) return;
        event.preventDefault();
        destino.focus();
      };
      button.addEventListener('keydown', fn);
      handlers.push({ el: button, fn });
    });

    return () => handlers.forEach(({ el, fn }) => el.removeEventListener('keydown', fn));
  }, [isGuest]);

  const navegar = (destino: Section) => {
    onNavigate(destino);
    setMobileOpen(false);
  };

  const sidebar = (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-slate-700/50 bg-slate-950/60 backdrop-blur-xl">
      <div className="flex items-center justify-center px-4 py-5">
        <img
          src="/landing/assets/logo-kaja.png"
          alt="Logo KAJA"
          className="h-auto w-[130px] object-contain"
        />
      </div>

      <div className="mx-4 mb-4 rounded-xl border border-slate-700/60 bg-gradient-to-b from-slate-900/80 to-slate-950/80 p-2.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-kaja-blue/15 text-kaja-blue border border-kaja-blue/30">
            <i className="fa-solid fa-building text-xs" aria-hidden="true" />
            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-slate-950" />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-xs font-semibold text-white" title={empresaLabel}>
              {empresaLabel}
            </strong>
            <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Conectado</span>
            </span>
          </div>
          {simulandoPro ? (
            <span className="shrink-0 rounded-full bg-kaja-yellow/20 border border-kaja-yellow/40 px-1.5 py-0.5 text-[9px] font-bold text-kaja-yellow">
              PRO
            </span>
          ) : null}
        </div>
      </div>

      {isDeveloper ? (
        <div className="mx-4 mb-4 rounded-kaja border border-slate-700/60 bg-slate-900/50 px-3 py-2">
          <button
            type="button"
            onClick={() => {
              if (isPro && empresa) {
                simulatePro(null);
              } else if (empresa) {
                simulatePro(empresa);
              } else {
                // No empresa selected, need to go to developer page
                onNavigate('developer');
              }
            }}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-kaja px-2 py-1.5 text-xs font-bold transition',
              isPro
                ? 'bg-kaja-yellow/20 text-kaja-yellow hover:bg-kaja-yellow/30'
                : 'bg-slate-800/80 text-slate-400 hover:bg-slate-700/80 hover:text-white'
            )}
          >
            <span className="flex items-center gap-2">
              <i className="fa-solid fa-crown" aria-hidden="true" />
              {isPro ? 'PRO activo' : 'Activar PRO'}
            </span>
            <span
              className={cn(
                'h-4 w-7 rounded-full transition',
                isPro ? 'bg-kaja-yellow' : 'bg-slate-600'
              )}
            >
              <span
                className={cn(
                  'block h-3 w-3 translate-y-0.5 rounded-full bg-white transition',
                  isPro ? 'translate-x-3.5' : 'translate-x-0.5'
                )}
              />
            </span>
          </button>
          {!empresa ? (
            <p className="mt-1 text-[10px] text-slate-500">
              Selecciona una empresa en Desarrollador web para activar PRO.
            </p>
          ) : null}
        </div>
      ) : null}

      <nav className="flex-1 overflow-y-auto px-2 pb-3">
        <ul ref={menuRef} className="space-y-4" role="tablist" aria-label="Secciones del panel">
          {grupos.map((grupo) => (
            <li key={grupo.titulo}>
              <span className="mb-1 block px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                {grupo.titulo}
              </span>
              <ul className="space-y-1">
                {grupo.items.map((item) => {
                  const activo = section === item.section;
                  const bloqueado = item.section === 'turnos' && !isPro;
                  return (
                    <li key={item.section}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activo}
                        onClick={() => navegar(item.section)}
                        className={cn(
                          'menu-item group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-all duration-200',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kaja-yellow/60',
                          activo
                            ? 'bg-gradient-to-r from-kaja-blue/20 via-kaja-blue/10 to-transparent text-kaja-blue font-bold shadow-[inset_3px_0_0_0_#38bdf8]'
                            : 'text-slate-400 hover:bg-slate-800/40 hover:text-white'
                        )}
                      >
                        <i className={`fa-solid ${item.icono} w-4 text-center`} aria-hidden="true" />
                        <span className="flex-1">{item.texto}</span>
                        {bloqueado ? (
                          <span
                            className="rounded-full bg-kaja-yellow/15 px-1.5 py-0.5 text-[9px] font-bold text-kaja-yellow"
                            title="Disponible en el plan PRO"
                          >
                            PRO
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </nav>

      <div className="kaja-divider" />
      <ul className="p-2">
        <li>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-kaja px-3 py-2.5 text-sm font-semibold text-slate-400 transition hover:bg-red-500/10 hover:text-red-300"
          >
            <i className="fa-solid fa-right-from-bracket w-4 text-center" aria-hidden="true" />
            <span>Cerrar sesion</span>
          </button>
        </li>
      </ul>
    </aside>
  );

  return (
    <>
      <div className="flex min-h-screen">
      {/* Sidebar escritorio */}
      <div className="sticky top-0 hidden h-screen lg:block">{sidebar}</div>

      {/* Sidebar movil */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative h-full">{sidebar}</div>
        </div>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-700/40 bg-slate-950/55 px-4 py-3 backdrop-blur-md lg:px-6">
          <button
            type="button"
            className="rounded-md p-2 text-slate-300 hover:bg-white/5 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu"
          >
            <i className="fa-solid fa-bars" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            {meta.topbar ? (
              <>
                <h1 className="truncate text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  {isGuest && section === 'dashboard' ? 'Dashboard' : meta.titulo}
                </h1>
                <p className="truncate text-xs text-slate-400 sm:text-sm">
                  {isGuest && section === 'dashboard' ? 'Vista limitada para invitado' : meta.subtitulo}
                </p>
              </>
            ) : (
              <div>
                <span className="block truncate text-sm font-semibold text-white sm:text-base">{meta.titulo}</span>
                <span className="block truncate text-[11px] text-slate-400">{meta.subtitulo}</span>
              </div>
            )}
          </div>

          {/* ESTADO DE CONEXION + COLA OFFLINE */}
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide ${
              !enLinea
                ? 'border-amber-400/50 bg-amber-950/50 text-amber-200'
                : pendientesCola > 0
                  ? 'border-kaja-blue/50 bg-kaja-blue/10 text-kaja-blue'
                  : 'border-emerald-400/40 bg-emerald-950/40 text-emerald-300'
            }`}
            title={
              !enLinea
                ? 'Sin conexion: las ventas se guardan localmente y se sincronizan solas'
                : pendientesCola > 0
                  ? `${pendientesCola} venta(s) pendientes de sincronizar`
                  : 'Conectado y sincronizado'
            }
          >
            <i
              className={`fa-solid ${
                !enLinea ? 'fa-wifi' : pendientesCola > 0 ? 'fa-cloud-arrow-up' : 'fa-circle-check'
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {!enLinea
                ? 'Sin conexion'
                : pendientesCola > 0
                  ? `${pendientesCola} en cola`
                  : 'En linea'}
            </span>
          </div>

          {!isGuest ? <NotificationsBell /> : null}

          {!isGuest ? (
            <button
              type="button"
              onClick={() => setMfaOpen(true)}
              className="rounded-md p-2 text-slate-300 hover:bg-white/5 hover:text-white"
              aria-label="Seguridad (MFA)"
              title="Seguridad (MFA)"
            >
              <i className="fa-solid fa-shield-halved" aria-hidden="true" />
            </button>
          ) : null}

          <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/60 bg-slate-900/60 px-3 py-1.5 backdrop-blur-md shadow-sm">
            <span className="relative grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-kaja-blue/25 to-kaja-blue/10 border border-kaja-blue/30 text-xs font-bold text-kaja-blue">
              {initials(usuarioLabel)}
              <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-slate-900" />
            </span>
            <div className="hidden text-right sm:block">
              <span className="block text-[9px] font-extrabold uppercase tracking-wider text-kaja-yellow">
                {rolLabel}
              </span>
              <strong className="block max-w-[160px] truncate text-xs text-white">{usuarioLabel}</strong>
            </div>
          </div>
        </header>

        <div className="flex-1 px-4 py-5 lg:px-6">{children}</div>
      </main>
    </div>
    <Modal
      open={mfaOpen}
      title="Seguridad (MFA)"
      onClose={() => setMfaOpen(false)}
      size="md"
    >
      <div className="space-y-3 text-sm text-slate-300">
        <p className="text-xs text-slate-400">
          Estado: <strong className="text-white">{mfaStatus.data?.enabled ? 'Activado' : 'Desactivado'}</strong>
        </p>
        {!mfaSecret && !mfaStatus.data?.enabled ? (
          <Button size="sm" onClick={() => mfaSetupMut.mutate()} loading={mfaSetupMut.isPending}>
            Generar código MFA
          </Button>
        ) : null}
        {mfaSecret ? (
          <div className="space-y-2">
            <p className="text-xs text-slate-400">Secreto (base32):</p>
            <code className="block break-all rounded bg-slate-900 px-2 py-1 text-xs text-kaja-yellow">{mfaSecret}</code>
            <p className="text-xs text-slate-400">URL OTP: {mfaOtpauth}</p>
            <input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="Código de 6 dígitos" className="h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" />
            <Button size="sm" onClick={() => mfaVerifyMut.mutate(mfaCode)} loading={mfaVerifyMut.isPending}>
              Activar MFA
            </Button>
          </div>
        ) : null}
        {mfaRecovery.length ? (
          <div className="rounded border border-kaja-yellow/30 bg-kaja-yellow/5 p-2 text-xs">
            <p className="font-semibold text-kaja-yellow">Códigos de recuperación (guárdalos):</p>
            <ul className="mt-1 grid grid-cols-2 gap-1 font-mono">
              {mfaRecovery.map((codigo) => (<li key={codigo}>{codigo}</li>))}
            </ul>
          </div>
        ) : null}
        {mfaStatus.data?.enabled ? (
          <div className="flex gap-2">
            <input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="Código para desactivar" className="h-10 flex-1 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" />
            <Button size="sm" variant="danger" onClick={() => mfaDisableMut.mutate(mfaCode)} loading={mfaDisableMut.isPending}>
              Desactivar
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
    </>
  );
}