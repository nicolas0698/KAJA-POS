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

/* =========================================================================
   LOGIN — paridad con renderLogin() del panel legacy (main.js:3820-4157)
   - Selector de 3 tarjetas: empresa / acceso directo / invitado.
   - Empresa: NIT + contrasena → lista de usuarios activos.
   - Staff: usuario + rol + contrasena. El rol elegido DEBE coincidir con
     el rol real del usuario (main.js:4041-4051).
   - Invitado: sesion de solo lectura sin credenciales.
   ========================================================================= */

export function LoginPage() {
  const { companyLogin, login, guestLogin, empresa, resetCompany, companyValidated } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState<LoginMode>('select');

  const [nit, setNit] = useState('');
  const [companyPassword, setCompanyPassword] = useState('');
  const [companyMessage, setCompanyMessage] = useState('');
  const [companyLoading, setCompanyLoading] = useState(false);

  const [usuario, setUsuario] = useState('');
  const [rol, setRol] = useState('DESARROLLADOR');
  const [password, setPassword] = useState('');
  const [staffMessage, setStaffMessage] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);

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
      setMode('staff');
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
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-5xl">
        {/* Barra de marca */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/landing/assets/logo-kaja.png"
              alt="Logo KAJA"
              className="h-12 w-auto object-contain brightness-0 invert"
            />
            <div>
              <strong className="block font-display text-2xl leading-none text-white">KAJA</strong>
              <small className="text-xs text-slate-400">Sistema de gestion empresarial</small>
            </div>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-kaja-blue/40 bg-kaja-blue/10 px-3 py-1 text-xs font-semibold text-kaja-blue">
            <i className="fa-solid fa-shield-halved" aria-hidden="true" /> Acceso seguro
          </span>
        </div>

        <div className="mb-6 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-kaja-blue">Acceso</span>
          <h1 className="mt-1 text-3xl font-semibold text-white sm:text-4xl">
            {mode === 'select' ? 'Elige como entrar' : mode === 'company' ? 'Valida tu empresa' : 'Acceso al sistema'}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {mode === 'select'
              ? 'Selecciona la forma de acceso que necesitas para usar el sistema.'
              : mode === 'company'
                ? 'Confirma el NIT y la clave de la empresa para continuar.'
                : 'Escribe tus credenciales para continuar.'}
          </p>
          {mode !== 'select' ? (
            <button
              type="button"
              onClick={() => setMode('select')}
              className="mt-3 text-xs font-semibold text-slate-400 underline-offset-4 hover:text-white hover:underline"
            >
              <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Volver a la pagina principal
            </button>
          ) : null}
        </div>

        {/* PASO 1 — SELECTOR */}
        {mode === 'select' ? (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <TarjetaAcceso
                icono="fa-building"
                tono="blue"
                paso="Paso 1 de 2"
                titulo="Validar empresa"
                subtitulo="Ingresa con tu NIT"
                texto="Valida el NIT de la empresa registrada por el desarrollador."
                onClick={() => setMode('company')}
              />
              <TarjetaAcceso
                icono="fa-user-gear"
                tono="gold"
                paso="Directo"
                titulo="Usuario y rol"
                subtitulo="Entrar al sistema"
                texto="Si ya conoces tu usuario y contrasena, entra directo."
                onClick={() => setMode('staff')}
              />
              <TarjetaAcceso
                icono="fa-eye"
                tono="slate"
                paso="Vista rapida"
                titulo="Sin credenciales"
                subtitulo="Entrar como invitado"
                texto="Consulta el inventario y los reportes en modo lectura."
                onClick={() => guestLogin()}
              />
            </div>
            <p className="mt-5 text-center text-xs text-slate-500">
              <i className="fa-solid fa-circle-info mr-1" aria-hidden="true" />
              Las empresas las crea el desarrollador del sistema. Si no tienes cuenta, solicitala al
              administrador.
            </p>
          </>
        ) : null}

        {/* PASO 1 — EMPRESA */}
        {mode === 'company' ? (
          <div className="mx-auto max-w-md">
            <div className="kaja-panel p-6">
              <div className="mb-4 flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
                  <i className="fa-solid fa-building" aria-hidden="true" />
                </span>
                <div>
                  <small className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Paso 1 de 2
                  </small>
                  <strong className="text-sm text-white">Valida la empresa</strong>
                </div>
              </div>

              <h2 className="mb-1 text-xl font-semibold text-white">Datos de la empresa</h2>
              <p className="mb-4 text-xs text-slate-400">
                Usa el NIT y la contrasena que te dio el desarrollador.
              </p>

              <form onSubmit={handleCompany} className="space-y-4" noValidate>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                    NIT de la empresa
                  </span>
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

              <p aria-live="polite" className="mt-3 min-h-5 text-xs text-red-300">
                {companyMessage}
              </p>

              <Button type="button" variant="secondary" fullWidth className="mt-1" onClick={goSelect}>
                Volver
              </Button>
            </div>
          </div>
        ) : null}

        {/* PASO 2 — STAFF */}
        {mode === 'staff' ? (
          <div className="mx-auto max-w-xl">
            <div className="kaja-panel p-6">
              <div className="mb-4 flex items-center gap-3">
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

              {companyValidated ? (
                <div className="mb-4 flex flex-wrap items-center gap-2 rounded-kaja border border-kaja-blue/30 bg-kaja-blue/8 px-3 py-2 text-sm">
                  <i className="fa-solid fa-building text-kaja-blue" aria-hidden="true" />
                  <span className="font-semibold text-white">{empresa?.nombre || 'Empresa activa'}</span>
                  <small className="text-xs text-slate-400">NIT {empresa?.nit || ''}</small>
                </div>
              ) : null}

              {usuarios.length ? (
                <>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Usuarios de la empresa
                  </p>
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
                          <strong className="block truncate text-xs text-white">
                            {u.nombre || u.usuario}
                          </strong>
                          <small className="block truncate text-[11px] text-slate-400">
                            {u.usuario} &middot; {u.rol}
                          </small>
                        </span>
                        <i className="fa-solid fa-chevron-right text-xs text-slate-500" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              <h2 className="mb-3 text-xl font-semibold text-white">
                {usuarios.length ? 'Confirma tu acceso' : 'Login del sistema'}
              </h2>

              <form onSubmit={handleStaff} className="space-y-4" noValidate>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Usuario
                  </span>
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
                      <option key={u.id} value={u.usuario}>
                        {u.rol}
                      </option>
                    ))}
                  </datalist>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Rol
                  </span>
                  <select
                    value={rol}
                    onChange={(e) => setRol(e.target.value)}
                    className="w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25"
                  >
                    {ROLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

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

              <p aria-live="polite" className="mt-3 min-h-5 text-xs text-red-300">
                {staffMessage}
              </p>

              <Button type="button" variant="secondary" fullWidth className="mt-1" onClick={goSelect}>
                Volver
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TarjetaAcceso({
  icono,
  tono,
  paso,
  titulo,
  subtitulo,
  texto,
  onClick
}: {
  icono: string;
  tono: 'blue' | 'gold' | 'slate';
  paso: string;
  titulo: string;
  subtitulo: string;
  texto: string;
  onClick: () => void;
}) {
  const tonos = {
    blue: 'bg-kaja-blue/15 text-kaja-blue',
    gold: 'bg-kaja-yellow/15 text-kaja-yellow',
    slate: 'bg-slate-500/15 text-slate-300'
  } as const;

  return (
    <button
      type="button"
      onClick={onClick}
      className="kaja-panel group flex h-full flex-col p-5 text-left transition hover:-translate-y-1 hover:border-kaja-blue/60 hover:shadow-kaja focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kaja-yellow/60"
    >
      <div className="mb-3 flex items-center gap-3">
        <span className={`grid h-11 w-11 place-items-center rounded-full ${tonos[tono]}`}>
          <i className={`fa-solid ${icono}`} aria-hidden="true" />
        </span>
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">{paso}</span>
          <strong className="block text-sm text-white">{titulo}</strong>
        </div>
      </div>
      <h2 className="text-lg font-semibold text-white">{subtitulo}</h2>
      <p className="mt-1 flex-1 text-xs text-slate-400">{texto}</p>
      <span className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-kaja bg-kaja-yellow text-sm font-bold text-kaja-bg transition group-hover:bg-kaja-yellow-strong">
        Continuar
      </span>
    </button>
  );
}
