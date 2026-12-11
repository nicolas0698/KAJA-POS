import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../store/auth';
import { useToast } from '../components/ui';
import { Button, Input, PasswordInput } from '../components/ui';
import { initials } from '../../lib/format';
import { api } from '../../lib/api';
import { safeRemove, safeSet } from '../../lib/storage';

type Tab = 'company' | 'direct';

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

  const [tab, setTab] = useState<Tab>('company');

  // Empresa (NIT)
  const [nit, setNit] = useState('');
  const [companyPassword, setCompanyPassword] = useState('');
  const [companyMessage, setCompanyMessage] = useState('');
  const [companyLoading, setCompanyLoading] = useState(false);

  // Usuario y clave
  const [usuario, setUsuario] = useState('');
  const [rol, setRol] = useState('CAJERO');
  const [password, setPassword] = useState('');
  const [staffMessage, setStaffMessage] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotUser, setForgotUser] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPendiente, setMfaPendiente] = useState(false);
  const [rememberUser, setRememberUser] = useState(() => {
    try {
      return localStorage.getItem('kajaRememberedUser') !== null;
    } catch {
      return false;
    }
  });

  // Cargar usuario recordado
  useEffect(() => {
    try {
      const remembered = localStorage.getItem('kajaRememberedUser');
      if (remembered) setUsuario(remembered);
    } catch {
      /* ignore */
    }
  }, []);

  // Enlace de recuperacion enviado por correo (?reset_token=...)
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('reset_token');
    if (token) setResetToken(token);
  }, []);

  const usuarios = companyValidated ? empresa?.usuarios || [] : [];

  const handleCompany = async (event: FormEvent) => {
    event.preventDefault();
    setCompanyMessage('');
    if (!nit.trim() || !companyPassword.trim()) {
      setCompanyMessage('Ingresa el NIT y la contraseña de la empresa.');
      return;
    }
    setCompanyLoading(true);
    try {
      const validada = await companyLogin(nit.trim(), companyPassword.trim());
      const total = Array.isArray(validada.usuarios) ? validada.usuarios.length : 0;
      toast.ok(`Empresa validada: ${total} usuario(s) disponibles`);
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
      setStaffMessage('Usuario y contraseña son requeridos.');
      return;
    }
    setStaffLoading(true);
    try {
      await login(usuario.trim(), password.trim(), rol, mfaPendiente ? mfaCode.trim() : undefined);
      setMfaPendiente(false);
      setMfaCode('');
      try {
        if (rememberUser) safeSet('kajaRememberedUser', usuario.trim());
        else safeRemove('kajaRememberedUser');
      } catch {
        /* ignore */
      }
      toast.ok('Sesión iniciada con éxito');
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'Credenciales incorrectas.';
      if (mensaje === 'MFA_REQUERIDO') {
        setMfaPendiente(true);
        setStaffMessage('Ingresa el código de tu app de autenticación (o un código de recuperación).');
      } else {
        setStaffMessage(mensaje);
      }
    } finally {
      setStaffLoading(false);
    }
  };

  const elegirUsuario = (nombreUsuario: string, rolUsuario: string) => {
    setUsuario(nombreUsuario);
    setRol(rolUsuario || 'CAJERO');
  };

  return (
    <div className="min-h-screen relative flex flex-col justify-between items-center bg-[#050c18] px-4 py-8 overflow-hidden select-none">
      {/* Luces y brillo ambiental */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[450px] w-[450px] rounded-full bg-gradient-to-tr from-kaja-blue/15 via-kaja-yellow/10 to-transparent blur-3xl opacity-75" />
        <div className="absolute -bottom-20 -left-20 h-72 w-72 rounded-full bg-blue-600/10 blur-3xl" />
        <div className="absolute -top-20 -right-20 h-72 w-72 rounded-full bg-kaja-yellow/10 blur-3xl" />
      </div>

      {/* Top bar navegación */}
      <header className="w-full max-w-4xl relative z-10 flex items-center justify-between py-2">
        <a
          href="/landing/"
          className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-3.5 py-1.5 text-xs font-semibold text-slate-400 hover:border-kaja-blue/50 hover:text-white transition backdrop-blur-md"
        >
          <i className="fa-solid fa-arrow-left text-[10px]" />
          <span>Volver al inicio</span>
        </a>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="hidden sm:inline">Servidor en línea</span>
        </div>
      </header>

      {/* Tarjeta Central Flotante */}
      <main className="w-full max-w-md relative z-10 my-auto py-6">
        <div className="rounded-2xl border border-slate-800/90 bg-gradient-to-b from-slate-900/90 via-slate-950/95 to-slate-950 p-6 sm:p-8 shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
          {/* Logo y Encabezado */}
          <div className="text-center">
            <img
              src="/landing/assets/logo-kaja.png"
              alt="Logo KAJA"
              className="h-16 w-auto object-contain mx-auto drop-shadow-[0_4px_18px_rgba(56,189,248,0.35)]"
            />
            <h1 className="mt-3 text-xl font-bold text-white tracking-tight">
              Ingresar al Sistema
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Control de inventario, punto de venta y facturación
            </p>
          </div>

          {/* Pestañas de modo de acceso */}
          <div className="my-6 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950/80 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('company');
                setStaffMessage('');
                setCompanyMessage('');
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-all ${
                tab === 'company'
                  ? 'bg-kaja-blue text-slate-950 shadow-sm font-black'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <i className="fa-solid fa-building text-xs" />
              <span>Acceso Empresa</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('direct');
                setStaffMessage('');
                setCompanyMessage('');
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-all ${
                tab === 'direct'
                  ? 'bg-kaja-yellow text-slate-950 shadow-sm font-black'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <i className="fa-solid fa-user-gear text-xs" />
              <span>Usuario Directo</span>
            </button>
          </div>

          {/* TAB 1: ACCESO EMPRESA (NIT) */}
          {tab === 'company' ? (
            <div>
              {!companyValidated ? (
                /* Paso 1: Validar Empresa por NIT */
                <form onSubmit={handleCompany} className="space-y-4" noValidate>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wide">
                      NIT de la Empresa
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500 pointer-events-none">
                        <i className="fa-solid fa-id-card text-xs" />
                      </span>
                      <input
                        value={nit}
                        onChange={(e) => setNit(e.target.value)}
                        placeholder="Ej. 900123456"
                        autoComplete="username"
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:ring-2 focus:ring-kaja-blue/20 outline-none transition"
                      />
                    </div>
                  </div>

                  <PasswordInput
                    label="Contraseña de la Empresa"
                    value={companyPassword}
                    onChange={(e) => setCompanyPassword(e.target.value)}
                    autoComplete="current-password"
                  />

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-400">¿Deseas probar?</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNit('900123456');
                        setCompanyPassword('empresa123');
                      }}
                      className="text-kaja-blue hover:text-kaja-yellow hover:underline transition font-semibold"
                    >
                      ⚡ Usar demo: NIT 900123456
                    </button>
                  </div>

                  <Button
                    type="submit"
                    fullWidth
                    loading={companyLoading}
                    className="py-2.5 font-bold mt-2 shadow-[0_4px_18px_rgba(56,189,248,0.25)]"
                  >
                    Validar Empresa {'->'}
                  </Button>
                </form>
              ) : (
                /* Paso 2: Empresa validada -> Elegir usuario y contraseña */
                <div>
                  <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                      <div className="min-w-0">
                        <strong className="block text-xs font-bold text-white truncate">
                          {empresa?.nombre || 'Empresa conectada'}
                        </strong>
                        <span className="text-[10px] text-slate-400 font-mono">NIT {empresa?.nit}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        resetCompany();
                        setCompanyMessage('');
                        setStaffMessage('');
                      }}
                      className="text-[11px] font-semibold text-slate-300 hover:text-white transition px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700"
                    >
                      Cambiar
                    </button>
                  </div>

                  {usuarios.length ? (
                    <div className="mb-4">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide block mb-2">
                        Elige tu usuario:
                      </span>
                      <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                        {usuarios.map((u) => {
                          const isSelected = usuario.toLowerCase() === u.usuario.toLowerCase();
                          return (
                            <button
                              key={`${u.id}-${u.usuario}`}
                              type="button"
                              onClick={() => elegirUsuario(u.usuario, String(u.rol))}
                              className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-all ${
                                isSelected
                                  ? 'border-kaja-yellow bg-kaja-yellow/20 shadow-[0_0_15px_rgba(250,204,21,0.2)]'
                                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                              }`}
                            >
                              <span
                                className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${
                                  isSelected ? 'bg-kaja-yellow text-slate-950' : 'bg-slate-800 text-kaja-blue'
                                }`}
                              >
                                {initials(u.nombre || u.usuario)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <strong className="block truncate text-xs text-white">{u.nombre || u.usuario}</strong>
                                <span className="block text-[9px] text-slate-400 uppercase font-semibold">
                                  {u.rol}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <form onSubmit={handleStaff} className="space-y-4" noValidate>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wide">
                        Nombre de Usuario
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500 pointer-events-none">
                          <i className="fa-solid fa-user text-xs" />
                        </span>
                        <input
                          value={usuario}
                          onChange={(e) => setUsuario(e.target.value)}
                          placeholder="Ej. admin"
                          autoComplete="username"
                          className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-yellow focus:ring-2 focus:ring-kaja-yellow/20 outline-none transition"
                        />
                      </div>
                    </div>

                    <PasswordInput
                      label="Contraseña"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                    />

                    {mfaPendiente ? (
                      <Input
                        label="Código MFA (6 dígitos)"
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value)}
                        placeholder="123456"
                        autoComplete="one-time-code"
                      />
                    ) : null}

                    <div className="flex items-center justify-between text-xs pt-1">
                      <label className="flex items-center gap-2 text-slate-400 cursor-pointer select-none">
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
                        className="text-kaja-blue hover:text-kaja-yellow transition hover:underline"
                      >
                        ¿Olvidaste tu clave?
                      </button>
                    </div>

                    <Button
                      type="submit"
                      variant="gold"
                      fullWidth
                      loading={staffLoading}
                      className="py-2.5 font-bold shadow-[0_4px_20px_rgba(250,204,21,0.25)]"
                    >
                      Iniciar Sesi?n {'->'}
                    </Button>
                  </form>
                </div>
              )}

              {companyMessage ? (
                <div role="alert" className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-300">
                  <i className="fa-solid fa-circle-exclamation shrink-0" />
                  <span>{companyMessage}</span>
                </div>
              ) : null}
            </div>
          ) : (
            /* TAB 2: USUARIO DIRECTO */
            <div>
              <form onSubmit={handleStaff} className="space-y-4" noValidate>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wide">
                    Usuario
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500 pointer-events-none">
                      <i className="fa-solid fa-user text-xs" />
                    </span>
                    <input
                      value={usuario}
                      onChange={(e) => setUsuario(e.target.value)}
                      placeholder="Ej. admin, cajero1"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-yellow focus:ring-2 focus:ring-kaja-yellow/20 outline-none transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wide">
                    Rol en el sistema
                  </label>
                  <select
                    value={rol}
                    onChange={(e) => setRol(e.target.value)}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-2.5 text-sm text-white focus:border-kaja-yellow focus:ring-2 focus:ring-kaja-yellow/20 outline-none transition"
                  >
                    {ROLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <PasswordInput
                  label="Contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />

                <div className="flex items-center justify-between text-xs pt-1">
                  <label className="flex items-center gap-2 text-slate-400 cursor-pointer select-none">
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
                    className="text-kaja-blue hover:text-kaja-yellow transition hover:underline"
                  >
                    ¿Olvidaste tu clave?
                  </button>
                </div>

                <Button
                  type="submit"
                  variant="gold"
                  fullWidth
                  loading={staffLoading}
                  className="py-2.5 font-bold shadow-[0_4px_20px_rgba(250,204,21,0.25)]"
                >
                  Ingresar al Panel {'->'}
                </Button>
              </form>
            </div>
          )}

          {staffMessage ? (
            <div role="alert" className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-300">
              <i className="fa-solid fa-circle-exclamation shrink-0" />
              <span>{staffMessage}</span>
            </div>
          ) : null}

          {showForgot ? (
            <form
              className="mt-4 rounded-xl border border-kaja-yellow/40 bg-kaja-yellow/10 p-3.5 text-xs text-amber-200"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!forgotUser.trim()) return;
                setForgotBusy(true);
                try {
                  await api.auth.forgotPassword(forgotUser.trim());
                  setForgotSent(true);
                } catch {
                  toast.error('No se pudo solicitar el restablecimiento.');
                } finally {
                  setForgotBusy(false);
                }
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold"><i className="fa-solid fa-key mr-1.5" /> Recuperar contraseña</span>
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="font-bold underline shrink-0 hover:text-white"
                >
                  Cerrar
                </button>
              </div>
              {forgotSent ? (
                <p className="mt-2">Si el usuario existe, recibirá instrucciones en su correo.</p>
              ) : (
                <>
                  <p className="mt-2 text-amber-100/80">Ingresa tu usuario para enviarte un enlace de recuperación.</p>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={forgotUser}
                      onChange={(event) => setForgotUser(event.target.value)}
                      placeholder="Usuario"
                      className="min-w-0 flex-1 rounded-lg border border-kaja-yellow/30 bg-slate-950/60 px-2 py-1.5 text-white"
                    />
                    <Button type="submit" size="sm" loading={forgotBusy}>Enviar</Button>
                  </div>
                </>
              )}
            </form>
          ) : null}

          {resetToken ? (
            <form
              className="mt-4 rounded-xl border border-kaja-blue/40 bg-kaja-blue/10 p-3.5 text-xs text-sky-200"
              onSubmit={async (event) => {
                event.preventDefault();
                if (newPassword.length < 8) {
                  toast.warn('La contraseña debe tener al menos 8 caracteres.');
                  return;
                }
                setResetBusy(true);
                try {
                  await api.auth.resetPassword(resetToken, newPassword);
                  toast.ok('Contraseña actualizada. Ingresa con tu nueva clave.');
                  setResetToken('');
                  setNewPassword('');
                } catch {
                  toast.error('El enlace es inválido o expiró.');
                } finally {
                  setResetBusy(false);
                }
              }}
            >
              <span className="font-semibold"><i className="fa-solid fa-shield-keyhole mr-1.5" /> Nueva contraseña</span>
              <div className="mt-2 flex gap-2">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="min-w-0 flex-1 rounded-lg border border-kaja-blue/30 bg-slate-950/60 px-2 py-1.5 text-white"
                />
                <Button type="submit" size="sm" loading={resetBusy}>Guardar</Button>
              </div>
            </form>
          ) : null}

          {/* Opción de Modo Invitado al pie */}
          <div className="mt-6 border-t border-slate-800/80 pt-5 text-center">
            <button
              type="button"
              onClick={() => guestLogin()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/60 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:border-kaja-blue/60 hover:text-white transition w-full group"
            >
              <i className="fa-solid fa-eye text-kaja-blue transition group-hover:scale-110" />
              <span>Explorar en Modo Invitado (Demo de consulta)</span>
            </button>
          </div>
        </div>
      </main>

      {/* Footer minimalista */}
      <footer className="w-full max-w-4xl relative z-10 text-center py-2 text-xs text-slate-500">
        <span>© {new Date().getFullYear()} KAJA - Software de Gestión Empresarial</span>
      </footer>
    </div>
  );
}
