import { useState } from 'react';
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
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* PANEL DE MARCA */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-kaja-bg-strong via-kaja-bg to-slate-950 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute inset-0 opacity-30">
          <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-kaja-blue/30 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-kaja-yellow/20 blur-3xl" />
        </div>
        <div className="relative z-10 flex items-center gap-3">
          <img src="/landing/assets/logo-kaja.png" alt="Logo KAJA" className="h-20 w-auto object-contain" />
        </div>
        <div className="relative z-10">
          <h2 className="font-display text-4xl font-semibold leading-tight text-white">
            Gestiona tu negocio con <span className="text-kaja-yellow">orden</span>
          </h2>
          <p className="mt-4 max-w-md text-sm text-slate-300">
            Inventario, facturacion, usuarios, empresas y reportes en una sola plataforma clara y segura.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-slate-300">
            <li className="flex items-center gap-2"><i className="fa-solid fa-check text-kaja-blue" aria-hidden="true" /> Multi-empresa con aislamiento por tenant</li>
            <li className="flex items-center gap-2"><i className="fa-solid fa-check text-kaja-blue" aria-hidden="true" /> Roles y 21 permisos configurables</li>
            <li className="flex items-center gap-2"><i className="fa-solid fa-check text-kaja-blue" aria-hidden="true" /> Reportes y exportacion a Excel</li>
            <li className="flex items-center gap-2"><i className="fa-solid fa-check text-kaja-blue" aria-hidden="true" /> Planes FREE y PRO con limites</li>
          </ul>
        </div>
        <div className="relative z-10 text-xs text-slate-500">
          © {new Date().getFullYear()} KAJA · Todos los derechos reservados
        </div>
      </aside>

      {/* FORMULARIO */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          {/* Logo mobile */}
          <div className="mb-8 flex items-center justify-between gap-4 lg:hidden">
            <img src="/landing/assets/logo-kaja.png" alt="Logo KAJA" className="h-16 w-auto object-contain" />
            <a
              href="/landing/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 transition hover:text-kaja-yellow"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true" /> Volver al sitio
            </a>
          </div>
          <div className="mb-6 hidden items-center justify-end lg:flex">
            <a
              href="/landing/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 transition hover:text-kaja-yellow"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true" /> Volver al sitio
            </a>
          </div>

          <div className="mb-6">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Acceso seguro</span>
            <h1 className="mt-1 text-3xl font-semibold text-white sm:text-4xl">
              {mode === 'select' ? 'Bienvenido' : mode === 'company' ? 'Valida tu empresa' : 'Inicia sesion'}
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {mode === 'select'
                ? 'Elige como quieres entrar al sistema.'
                : mode === 'company'
                  ? 'Confirma el NIT y la clave de la empresa.'
                  : 'Escribe tus credenciales para continuar.'}
            </p>
          </div>

          {mode === 'select' ? (
            <>
              <div className="grid gap-3">
                <button
                  type="button"
                  onClick={() => { setMode('company'); }}
                  className="kaja-panel group flex items-center gap-4 p-4 text-left transition hover:-translate-y-0.5 hover:border-kaja-blue/60"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
                    <i className="fa-solid fa-building" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <strong className="block text-sm text-white">Empresa (NIT)</strong>
                    <small className="block text-xs text-slate-400">Valida la empresa y elige tu usuario</small>
                  </span>
                  <i className="fa-solid fa-chevron-right text-slate-500 group-hover:text-kaja-blue" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('staff'); }}
                  className="kaja-panel group flex items-center gap-4 p-4 text-left transition hover:-translate-y-0.5 hover:border-kaja-yellow/60"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-kaja-yellow/15 text-kaja-yellow">
                    <i className="fa-solid fa-user-gear" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <strong className="block text-sm text-white">Usuario directo</strong>
                    <small className="block text-xs text-slate-400">Entra con usuario y rol</small>
                  </span>
                  <i className="fa-solid fa-chevron-right text-slate-500 group-hover:text-kaja-yellow" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => guestLogin()}
                  className="kaja-panel group flex items-center gap-4 p-4 text-left transition hover:-translate-y-0.5 hover:border-slate-500/60"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-slate-500/15 text-slate-300">
                    <i className="fa-solid fa-eye" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <strong className="block text-sm text-white">Invitado</strong>
                    <small className="block text-xs text-slate-400">Consulta en modo lectura</small>
                  </span>
                  <i className="fa-solid fa-chevron-right text-slate-500" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-5 text-center text-xs text-slate-500">
                <i className="fa-solid fa-circle-info mr-1" aria-hidden="true" />
                Las empresas las crea el desarrollador. Si no tienes cuenta, solicitala al administrador.
              </p>
            </>
          ) : null}

          {mode === 'company' ? (
            <div className="kaja-panel p-6">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
                    <i className="fa-solid fa-building" aria-hidden="true" />
                  </span>
                  <div>
                    <small className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">Paso 1 de 2</small>
                    <strong className="text-sm text-white">Valida la empresa</strong>
                  </div>
                </div>
                <button type="button" onClick={goSelect} className="text-xs font-semibold text-slate-400 hover:text-white">
                  <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Volver
                </button>
              </div>

              <form onSubmit={handleCompany} className="space-y-4" noValidate>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">NIT de la empresa</span>
                  <input
                    value={nit}
                    onChange={(e) => setNit(e.target.value)}
                    placeholder="900123456-7"
                    autoComplete="username"
                    className="w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25"
                  />
                </label>
                <PasswordInput
                  label="Contrasena de la empresa"
                  value={companyPassword}
                  onChange={(e) => setCompanyPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <Button type="submit" fullWidth loading={companyLoading}>
                  Validar empresa
                </Button>
              </form>
              <p aria-live="polite" className="mt-3 min-h-5 text-xs text-red-300">{companyMessage}</p>
            </div>
          ) : null}

          {mode === 'staff' ? (
            <div className="kaja-panel p-6">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-kaja-yellow/15 text-kaja-yellow">
                    <i className="fa-solid fa-user-gear" aria-hidden="true" />
                  </span>
                  <div>
                    <small className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      {companyValidated ? 'Paso 2 de 2' : 'Acceso directo'}
                    </small>
                    <strong className="text-sm text-white">
                      {companyValidated ? 'Elige tu usuario' : 'Usuario y rol'}
                    </strong>
                  </div>
                </div>
                <button type="button" onClick={goSelect} className="text-xs font-semibold text-slate-400 hover:text-white">
                  <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Volver
                </button>
              </div>

              {companyValidated ? (
                <div className="mb-4 flex flex-wrap items-center gap-2 rounded-kaja border border-kaja-blue/30 bg-kaja-blue/8 px-3 py-2 text-sm">
                  <i className="fa-solid fa-building text-kaja-blue" aria-hidden="true" />
                  <span className="font-semibold text-white">{empresa?.nombre || 'Empresa activa'}</span>
                  <small className="text-xs text-slate-400">NIT {empresa?.nit || ''}</small>
                </div>
              ) : null}

              {usuarios.length ? (
                <div className="mb-4 grid gap-2 sm:grid-cols-2">
                  {usuarios.map((u) => (
                    <button
                      key={`${u.id}-${u.usuario}`}
                      type="button"
                      onClick={() => elegirUsuario(u.usuario, String(u.rol))}
                      className="flex items-center gap-2 rounded-kaja border border-slate-700/70 bg-slate-900/40 px-3 py-2 text-left transition hover:border-kaja-blue/60 hover:bg-slate-900"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-kaja-blue/20 text-xs font-bold text-kaja-blue">
                        {initials(u.nombre || u.usuario)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-xs text-white">{u.nombre || u.usuario}</strong>
                        <small className="block truncate text-[11px] text-slate-400">{u.usuario} · {u.rol}</small>
                      </span>
                      <i className="fa-solid fa-chevron-right text-xs text-slate-500" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ) : null}

              <form onSubmit={handleStaff} className="space-y-4" noValidate>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Usuario</span>
                  <input
                    value={usuario}
                    onChange={(e) => setUsuario(e.target.value)}
                    placeholder="Usuario"
                    autoComplete="username"
                    list="kajaUsuariosList"
                    className="w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25"
                  />
                  <datalist id="kajaUsuariosList">
                    {usuarios.map((u) => (
                      <option key={u.id} value={u.usuario}>{u.rol}</option>
                    ))}
                  </datalist>
                </label>

                {!companyValidated ? (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Rol</span>
                    <select
                      value={rol}
                      onChange={(e) => setRol(e.target.value)}
                      className="w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25"
                    >
                      {ROLES.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    <small className="mt-1 block text-[11px] text-slate-500">
                      Se verifica contra tu rol real. Si no coincide, el acceso se rechaza.
                    </small>
                  </label>
                ) : null}

                <PasswordInput
                  label="Contrasena"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />

                <Button type="submit" fullWidth loading={staffLoading}>
                  Entrar al sistema
                </Button>
              </form>

              <div className="mt-3 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setShowForgot(true)}
                  className="font-semibold text-kaja-blue hover:underline"
                >
                  Olvide mi contrasena
                </button>
                <p aria-live="polite" className="text-red-300">{staffMessage}</p>
              </div>

              {showForgot ? (
                <div className="mt-4 rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 p-4 text-sm text-amber-100">
                  <i className="fa-solid fa-key mr-2" aria-hidden="true" />
                  Contacta al administrador de tu empresa o al desarrollador para restablecer tu contrasena.
                  <button type="button" onClick={() => setShowForgot(false)} className="ml-2 font-bold underline">Cerrar</button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}