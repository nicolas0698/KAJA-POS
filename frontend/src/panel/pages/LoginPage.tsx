import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../store/auth';
import { useToast } from '../components/ui';
import { Button, PasswordInput } from '../components/ui';
import { initials } from '../../lib/format';

type LoginMode = 'select' | 'company' | 'staff';

const ROLES = [
  ['ADMINISTRADOR', 'Administrador'],
  ['CAJERO', 'Cajero'],
  ['INVENTARIO', 'Inventario'],
  ['EDITOR', 'Editor (edita todo)'],
  ['DESARROLLADOR', 'Desarrollador (acceso total)']
];

export function LoginPage() {
  const { companyLogin, login, guestLogin, empresa, resetCompany, companyValidated } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState<LoginMode>('select');

  const [nit, setNit] = useState('');
  const [companyPassword, setCompanyPassword] = useState('');
  const [companyMessage, setCompanyMessage] = useState('');
  const [companyLoading, setCompanyLoading] = useState(false);

  const [usuario, setUsuario] = useState('');
  /* P1.8: el rol preseleccionado es el MENOS privilegiado. Arrancar en
     DESARROLLADOR invitaba a errores (y a probar credenciales ajenas con
     un rol que no era). El login de todos modos valida el rol real. */
  const [rol, setRol] = useState('CAJERO');
  const [password, setPassword] = useState('');
  const [staffMessage, setStaffMessage] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [rememberUser, setRememberUser] = useState(() => {
    try { return localStorage.getItem('kajaRememberedUser') !== null; } catch { return false; }
  });

  // Cargar usuario recordado al montar
  useEffect(() => {
    try {
      const remembered = localStorage.getItem('kajaRememberedUser');
      if (remembered) setUsuario(remembered);
    } catch { /* ignore */ }
  }, []);

  const usuarios = companyValidated ? empresa?.usuarios || [] : [];

  const handleCompany = async (event: FormEvent) => {
    event.preventDefault();
    setCompanyMessage('');
    if (!nit.trim() || !companyPassword.trim()) {
      setCompanyMessage('NIT y contrasena son obligatorios.');
      return;
    }
    setCompanyLoading(true);
    try {
      const validada = await companyLogin(nit.trim(), companyPassword.trim());
      const total = Array.isArray(validada.usuarios) ? validada.usuarios.length : 0;
      toast.ok(`EMPRESA VALIDADA · ${total} usuario(s) disponible(s)`);
      setCompanyPassword('');
    } catch (error) {
      setCompanyMessage(error instanceof Error ? error.message : 'Credenciales de empresa incorrectas.');
    } finally {
      setCompanyLoading(false);
    }
  };

  const handleStaff = async (event: FormEvent) => {
    event.preventDefault();
    setStaffMessage('');
    if (!usuario.trim() || !password.trim()) {
      setStaffMessage('Usuario y contrasena son obligatorios.');
      return;
    }
    setStaffLoading(true);
    try {
      await login(usuario.trim(), password.trim(), rol);
      // Guardar usuario recordado si aplica
      try {
        if (rememberUser) localStorage.setItem('kajaRememberedUser', usuario.trim());
        else localStorage.removeItem('kajaRememberedUser');
      } catch { /* ignore */ }
      toast.ok('Sesion iniciada');
    } catch (error) {
      setStaffMessage(error instanceof Error ? error.message : 'No se pudo iniciar sesion.');
    } finally {
      setStaffLoading(false);
    }
  };

  const goSelect = () => {
    setMode('select');
    setCompanyMessage('');
    setStaffMessage('');
    resetCompany();
  };

  const elegirUsuario = (nombreUsuario: string, rolUsuario: string) => {
    setUsuario(nombreUsuario);
    setRol(rolUsuario || 'CAJERO');
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-gradient-to-br from-kaja-bg via-[#081225] to-slate-950">
      {/* PANEL DE MARCA */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-kaja-bg-strong via-kaja-bg to-slate-950 lg:flex lg:flex-col lg:justify-between lg:p-12 border-r border-slate-800/80">
        {/* Luces y texturas ambientales */}
        <div className="pointer-events-none absolute inset-0 opacity-40">
          <div className="absolute -top-32 -left-32 h-96 w-96 rounded-full bg-kaja-blue/25 blur-3xl" />
          <div className="absolute top-1/2 -right-32 h-96 w-96 rounded-full bg-kaja-yellow/15 blur-3xl" />
          <div className="absolute -bottom-24 left-1/3 h-80 w-80 rounded-full bg-blue-600/20 blur-3xl" />
          <div
            className="absolute inset-0 opacity-15"
            style={{
              backgroundImage: 'radial-gradient(rgba(56, 189, 248, 0.4) 1px, transparent 1px)',
              backgroundSize: '24px 24px'
            }}
          />
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/landing/assets/logo-kaja.png"
              alt="Logo KAJA"
              className="h-20 w-auto object-contain drop-shadow-[0_4px_20px_rgba(56,189,248,0.35)]"
            />
          </div>
          <span className="rounded-full border border-kaja-blue/40 bg-kaja-blue/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-kaja-blue backdrop-blur-md">
            Acceso Corporativo
          </span>
        </div>

        <div className="relative z-10 my-auto py-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-kaja-yellow/30 bg-kaja-yellow/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-kaja-yellow backdrop-blur-md">
            <i className="fa-solid fa-sparkles text-[10px]" aria-hidden="true" />
            Control empresarial 360°
          </span>
          <h2 className="mt-4 font-display text-4xl xl:text-5xl font-semibold leading-tight text-white">
            Gestiona tu negocio con <span className="text-kaja-yellow drop-shadow-[0_0_24px_rgba(250,204,21,0.35)]">orden</span> y precisión
          </h2>
          <p className="mt-4 max-w-md text-sm text-slate-300/90 leading-relaxed">
            Inventario, facturación electrónica, cierres de caja y analítica centralizada en una sola plataforma segura.
          </p>

          {/* Tarjeta flotante glassmorphic con métrica destacada */}
          <div className="mt-8 max-w-md rounded-kaja-lg border border-slate-700/60 bg-slate-900/60 p-4 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-emerald-400">
                <i className="fa-solid fa-shield-check text-base" aria-hidden="true" />
              </span>
              <div>
                <strong className="block text-xs font-bold text-white">Multi-empresa con Aislamiento Tenant</strong>
                <small className="text-[11px] text-slate-400">Cada negocio opera con datos y roles 100% independientes</small>
              </div>
            </div>
          </div>

          <ul className="mt-6 space-y-2.5 text-xs text-slate-300">
            <li className="flex items-center gap-2.5">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-kaja-blue/20 text-[10px] text-kaja-blue">
                <i className="fa-solid fa-check" aria-hidden="true" />
              </span>
              Inventario en tiempo real con alerta de stock crítico
            </li>
            <li className="flex items-center gap-2.5">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-kaja-blue/20 text-[10px] text-kaja-blue">
                <i className="fa-solid fa-check" aria-hidden="true" />
              </span>
              Punto de venta rápido con cálculo automático de IVA y múltiples medios de pago
            </li>
            <li className="flex items-center gap-2.5">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-kaja-blue/20 text-[10px] text-kaja-blue">
                <i className="fa-solid fa-check" aria-hidden="true" />
              </span>
              Reportes ejecutivos y exportación instantánea a Excel
            </li>
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
          <span>© {new Date().getFullYear()} KAJA · Software de Gestión</span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" /> Servidor en línea
          </span>
        </div>
      </aside>

      {/* FORMULARIO */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-8 relative">
        {/* Glow de fondo móvil */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 h-72 w-72 rounded-full bg-kaja-blue/20 blur-3xl" />
        </div>

        <div className="w-full max-w-md relative z-10">
          {/* Logo mobile */}
          <div className="mb-8 flex items-center justify-between gap-4 lg:hidden">
            <img src="/landing/assets/logo-kaja.png" alt="Logo KAJA" className="h-16 w-auto object-contain drop-shadow-[0_2px_12px_rgba(56,189,248,0.3)]" />
            <a
              href="/landing/"
              className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/60 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-kaja-yellow hover:text-kaja-yellow"
            >
              <i className="fa-solid fa-arrow-left text-[11px]" aria-hidden="true" /> Volver al sitio
            </a>
          </div>
          <div className="mb-6 hidden items-center justify-end lg:flex">
            <a
              href="/landing/"
              className="group inline-flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/40 px-3.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-kaja-yellow/60 hover:text-kaja-yellow"
            >
              <i className="fa-solid fa-arrow-left text-[11px] transition group-hover:-translate-x-0.5" aria-hidden="true" /> Volver a la página principal
            </a>
          </div>

          <div className="mb-6">
            <span className="inline-block rounded-full bg-kaja-blue/15 px-3 py-0.5 text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">
              Acceso seguro
            </span>
            <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">
              {mode === 'select' ? 'Bienvenido a KAJA' : mode === 'company' ? 'Valida tu empresa' : 'Inicia sesión'}
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {mode === 'select'
                ? 'Selecciona cómo deseas ingresar al sistema:'
                : mode === 'company'
                  ? 'Ingresa el NIT y la contraseña corporativa para autenticarte.'
                  : 'Ingresa con tus credenciales de usuario asignadas.'}
            </p>
          </div>

          {mode === 'select' ? (
            <>
              <div className="grid gap-3.5">
                <button
                  type="button"
                  onClick={() => { setMode('company'); }}
                  className="kaja-panel group relative flex items-center gap-4 p-4 text-left transition-all duration-200 hover:-translate-y-1 hover:border-kaja-blue/70 hover:shadow-[0_12px_30px_rgba(56,189,248,0.2)]"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-kaja-blue/20 to-blue-600/30 text-kaja-blue border border-kaja-blue/30 group-hover:scale-105 transition">
                    <i className="fa-solid fa-building text-lg" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <div className="flex items-center gap-2">
                      <strong className="block text-sm font-bold text-white">Empresa (NIT)</strong>
                      <span className="rounded-full bg-kaja-blue/20 px-2 py-0.5 text-[10px] font-bold text-kaja-blue">Recomendado</span>
                    </div>
                    <small className="block text-xs text-slate-400 mt-0.5">Valida el NIT empresarial y elige tu usuario</small>
                  </span>
                  <i className="fa-solid fa-chevron-right text-slate-500 transition group-hover:translate-x-1 group-hover:text-kaja-blue" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => { setMode('staff'); }}
                  className="kaja-panel group relative flex items-center gap-4 p-4 text-left transition-all duration-200 hover:-translate-y-1 hover:border-kaja-yellow/70 hover:shadow-[0_12px_30px_rgba(250,204,21,0.18)]"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-kaja-yellow/20 to-amber-600/30 text-kaja-yellow border border-kaja-yellow/30 group-hover:scale-105 transition">
                    <i className="fa-solid fa-user-gear text-lg" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <strong className="block text-sm font-bold text-white">Usuario directo</strong>
                    <small className="block text-xs text-slate-400 mt-0.5">Ingreso directo con usuario y contraseña</small>
                  </span>
                  <i className="fa-solid fa-chevron-right text-slate-500 transition group-hover:translate-x-1 group-hover:text-kaja-yellow" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => guestLogin()}
                  className="kaja-panel group relative flex items-center gap-4 p-4 text-left transition-all duration-200 hover:-translate-y-1 hover:border-slate-500/70 hover:shadow-lg"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-800/80 text-slate-300 border border-slate-700/60 group-hover:scale-105 transition">
                    <i className="fa-solid fa-eye text-lg" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <div className="flex items-center gap-2">
                      <strong className="block text-sm font-bold text-white">Modo Invitado</strong>
                      <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-[10px] font-semibold text-slate-300">Demo</span>
                    </div>
                    <small className="block text-xs text-slate-400 mt-0.5">Explora el panel en modo solo lectura</small>
                  </span>
                  <i className="fa-solid fa-chevron-right text-slate-500 transition group-hover:translate-x-1" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-6 rounded-kaja border border-slate-800/80 bg-slate-900/40 p-3 text-center text-xs text-slate-400">
                <i className="fa-solid fa-circle-info text-kaja-blue mr-1.5" aria-hidden="true" />
                ¿Necesitas una nueva cuenta de empresa? Solicítala al administrador o desarrollador.
              </div>
            </>
          ) : null}

          {mode === 'company' ? (
            <div className="kaja-panel p-6 sm:p-7 border border-kaja-blue/30 shadow-2xl">
              {/* Stepper Header */}
              <div className="mb-6 flex items-center justify-between border-b border-slate-800/80 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-kaja-blue/15 text-kaja-blue border border-kaja-blue/30">
                    <i className="fa-solid fa-building text-base" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-kaja-blue" />
                      <small className="text-[11px] font-bold uppercase tracking-wide text-kaja-blue">Paso 1 de 2</small>
                    </div>
                    <strong className="text-sm font-bold text-white">Autenticación de Empresa</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={goSelect}
                  className="rounded-lg border border-slate-700/60 bg-slate-900/60 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white transition"
                >
                  <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Volver
                </button>
              </div>

              <form onSubmit={handleCompany} className="space-y-4" noValidate>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                    NIT o Identificación de la empresa
                  </span>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500 pointer-events-none">
                      <i className="fa-solid fa-id-card" aria-hidden="true" />
                    </span>
                    <input
                      value={nit}
                      onChange={(e) => setNit(e.target.value)}
                      placeholder="Ej. 900123456-7"
                      autoComplete="username"
                      className="w-full rounded-kaja border border-slate-700/80 bg-slate-950/70 pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25 transition"
                    />
                  </div>
                </label>
                <PasswordInput
                  label="Contraseña de la empresa"
                  value={companyPassword}
                  onChange={(e) => setCompanyPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-400">¿Deseas probar el sistema?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNit('900123456');
                      setCompanyPassword('empresa123');
                    }}
                    className="text-kaja-blue hover:text-kaja-yellow hover:underline transition font-semibold"
                  >
                    Cargar NIT de prueba
                  </button>
                </div>
                <Button type="submit" fullWidth loading={companyLoading} className="mt-2">
                  <i className="fa-solid fa-key text-xs mr-1" aria-hidden="true" /> Validar Empresa
                </Button>
              </form>

              {companyMessage ? (
                <div role="alert" className="mt-4 flex items-center gap-2 rounded-kaja border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-300">
                  <i className="fa-solid fa-circle-exclamation shrink-0" aria-hidden="true" />
                  <span>{companyMessage}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {mode === 'staff' ? (
            <div className="kaja-panel p-6 sm:p-7 border border-kaja-yellow/30 shadow-2xl">
              {/* Stepper Header */}
              <div className="mb-5 flex items-center justify-between border-b border-slate-800/80 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-kaja-yellow/15 text-kaja-yellow border border-kaja-yellow/30">
                    <i className="fa-solid fa-user-gear text-base" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-kaja-yellow" />
                      <small className="text-[11px] font-bold uppercase tracking-wide text-kaja-yellow">
                        {companyValidated ? 'Paso 2 de 2' : 'Acceso Directo'}
                      </small>
                    </div>
                    <strong className="text-sm font-bold text-white">
                      {companyValidated ? 'Elige tu usuario y clave' : 'Credenciales de acceso'}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={goSelect}
                  className="rounded-lg border border-slate-700/60 bg-slate-900/60 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white transition"
                >
                  <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Volver
                </button>
              </div>

              {companyValidated ? (
                <div className="mb-4 flex items-center justify-between rounded-kaja border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
                    <span className="font-bold text-emerald-200 truncate">{empresa?.nombre || 'Empresa activa'}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">NIT {empresa?.nit || ''}</span>
                </div>
              ) : null}

              {usuarios.length ? (
                <div className="mb-4">
                  <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Usuarios disponibles en esta empresa:
                  </span>
                  <div className="grid gap-2 sm:grid-cols-2 max-h-48 overflow-y-auto pr-1">
                    {usuarios.map((u) => {
                      const isSelected = usuario.toLowerCase() === u.usuario.toLowerCase();
                      return (
                        <button
                          key={`${u.id}-${u.usuario}`}
                          type="button"
                          onClick={() => elegirUsuario(u.usuario, String(u.rol))}
                          className={`flex items-center gap-2.5 rounded-kaja border p-2.5 text-left transition-all ${
                            isSelected
                              ? 'border-kaja-yellow bg-kaja-yellow/15 shadow-[0_0_15px_rgba(250,204,21,0.2)]'
                              : 'border-slate-700/80 bg-slate-900/50 hover:border-kaja-blue/60 hover:bg-slate-900'
                          }`}
                        >
                          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-bold ${
                            isSelected ? 'bg-kaja-yellow text-slate-950' : 'bg-slate-800 text-kaja-blue'
                          }`}>
                            {initials(u.nombre || u.usuario)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-xs text-white">{u.nombre || u.usuario}</strong>
                            <small className="block truncate text-[10px] text-slate-400 uppercase font-semibold">{u.rol}</small>
                          </span>
                          {isSelected ? (
                            <i className="fa-solid fa-check text-xs text-kaja-yellow" aria-hidden="true" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <form onSubmit={handleStaff} className="space-y-4" noValidate>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">Nombre de Usuario</span>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500 pointer-events-none">
                      <i className="fa-solid fa-user text-xs" aria-hidden="true" />
                    </span>
                    <input
                      value={usuario}
                      onChange={(e) => setUsuario(e.target.value)}
                      placeholder="Ej. admin, cajero1"
                      autoComplete="username"
                      list="kajaUsuariosList"
                      className="w-full rounded-kaja border border-slate-700/80 bg-slate-950/70 pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-yellow focus:outline-none focus:ring-2 focus:ring-kaja-yellow/25 transition"
                    />
                  </div>
                  <datalist id="kajaUsuariosList">
                    {usuarios.map((u) => (
                      <option key={u.id} value={u.usuario}>{u.rol}</option>
                    ))}
                  </datalist>
                </label>

                {!companyValidated ? (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">Rol</span>
                    <select
                      value={rol}
                      onChange={(e) => setRol(e.target.value)}
                      className="w-full rounded-kaja border border-slate-700/80 bg-slate-950/70 px-3 py-2.5 text-sm text-white focus:border-kaja-yellow focus:outline-none focus:ring-2 focus:ring-kaja-yellow/25 transition"
                    >
                      {ROLES.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    <small className="mt-1 block text-[11px] text-slate-500">
                      Se verifica contra el rol asignado en la base de datos.
                    </small>
                  </label>
                ) : null}

                <PasswordInput
                  label="Contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />

                <div className="flex items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberUser}
                      onChange={(e) => setRememberUser(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-kaja-yellow focus:ring-2 focus:ring-kaja-yellow/25"
                    />
                    Recordar usuario
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgot(true)}
                    className="text-xs font-semibold text-kaja-blue hover:text-kaja-yellow transition hover:underline"
                  >
                    ¿Olvidaste tu clave?
                  </button>
                </div>

                <Button type="submit" variant="gold" fullWidth loading={staffLoading} className="mt-2 font-bold shadow-[0_10px_25px_rgba(250,204,21,0.25)]">
                  <i className="fa-solid fa-arrow-right-to-bracket mr-1" aria-hidden="true" /> Entrar al sistema
                </Button>
              </form>

              {staffMessage ? (
                <div role="alert" className="mt-4 flex items-center gap-2 rounded-kaja border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-300">
                  <i className="fa-solid fa-circle-exclamation shrink-0" aria-hidden="true" />
                  <span>{staffMessage}</span>
                </div>
              ) : null}

              {showForgot ? (
                <div className="mt-4 rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 p-3.5 text-xs text-amber-200">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <i className="fa-solid fa-key mr-1.5" aria-hidden="true" />
                      Contacta al administrador de tu empresa o al desarrollador del sistema para restablecer tu contraseña.
                    </div>
                    <button type="button" onClick={() => setShowForgot(false)} className="font-bold underline shrink-0 hover:text-white">
                      Cerrar
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}