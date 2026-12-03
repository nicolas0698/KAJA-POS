import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../../lib/api';
import type { Empresa, Rol, SessionUser } from '../../lib/types';

/* =========================================================================
   SESION KAJA
   Fuente unica de verdad en React. Reproduce exactamente las claves de
   localStorage del panel legacy para que ambos convivan durante el cutover:

     token             JWT
     empresaSession    { id, nombre, nit, usuarios[] }
     kajaSessionUser   usuario autenticado
     kajaSessionRole   rol en texto
     kajaGuestMode     '1' en modo invitado
   ========================================================================= */

const ROLES_PRIVILEGIADOS = ['ADMINISTRADOR', 'EDITOR', 'DESARROLLADOR', 'DEVELOPER'];

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function leerSesion(): AuthState {
  const token = localStorage.getItem('token');
  const guest = localStorage.getItem('kajaGuestMode') === '1';

  if (!token && !guest) {
    return { token: null, user: null, empresa: null, role: null, isGuest: false };
  }

  const user = safeParse<SessionUser>(localStorage.getItem('kajaSessionUser'));
  const empresa = safeParse<Empresa>(localStorage.getItem('empresaSession'));
  const role = (localStorage.getItem('kajaSessionRole') || user?.rol || (guest ? 'INVITADO' : null)) as Rol | null;

  return { token, user: guest ? null : user, empresa, role, isGuest: guest };
}

interface AuthState {
  token: string | null;
  user: SessionUser | null;
  empresa: Empresa | null;
  role: Rol | null;
  isGuest: boolean;
}

interface AuthContextValue extends AuthState {
  /** true solo despues de validar la empresa en esta sesion de login. */
  companyValidated: boolean;
  /** Paso 1 del login: valida NIT + contrasena de la empresa. */
  companyLogin: (nit: string, password: string) => Promise<Empresa>;
  /** Paso 2: valida credenciales y que el rol elegido coincida con el real. */
  login: (usuario: string, password: string, rolSeleccionado?: string, mfaCode?: string) => Promise<SessionUser>;
  /** Acceso de solo lectura sin credenciales. */
  guestLogin: () => void;
  logout: () => void;
  /** Limpia la sesion de empresa y vuelve al selector (boton "Volver"). */
  resetCompany: () => void;
  can: (permiso: string) => boolean;
  isPrivileged: boolean;
  /** Solo DESARROLLADOR/DEVELOPER: crea empresas, edita roles y planes. */
  isDeveloper: boolean;
  isPro: boolean;
  /** Actualiza la empresa en memoria y en localStorage (plan, límite, etc.). */
  patchEmpresa: (patch: Partial<Empresa>) => void;
  /** Solo desarrollador: simula una empresa PRO para probar funcionalidades. */
  simulatePro: (empresa: Empresa | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(leerSesion);
  const [companyValidated, setCompanyValidated] = useState(false);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('kajaGuestMode');
    localStorage.removeItem('kajaSessionRole');
    localStorage.removeItem('kajaSessionUser');
    /* P1.7: higiene completa en terminales compartidas: la empresa
       simulada y el cache de productos del usuario anterior no deben
       sobrevivir al cierre de sesion. */
    localStorage.removeItem('empresaSession');
    localStorage.removeItem('kajaProductos');
    setCompanyValidated(false);
    setState({ token: null, user: null, empresa: null, role: null, isGuest: false });
  }, []);

  /* El cliente HTTP emite este evento en cualquier 401. */
  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('kaja:unauthorized', onUnauthorized);
    return () => window.removeEventListener('kaja:unauthorized', onUnauthorized);
  }, [logout]);

  /* P1.7: al montar (y al cambiar de token) se revalida la sesion contra
     el servidor. Si el JWT ya no es valido (usuario desactivado, sesion
     cerrada en otra pestana, expiracion), /auth/me responde 401 y el
     evento kaja:unauthorized limpia la sesion en TODAS las vistas. Un
     error de red no desloguea (el 401 solo lo emite el servidor). */
  useEffect(() => {
    if (!state.token) return;
    let vivo = true;
    api.auth
      .me()
      .then((res) => {
        if (!vivo) return;
        const usuario = res?.usuario as SessionUser | undefined;
        if (usuario?.id) {
          setState((prev) => {
            if (!prev.token) return prev;
            const role = String(usuario.rol || prev.role || '').toUpperCase() as Rol;
            localStorage.setItem('kajaSessionUser', JSON.stringify(usuario));
            localStorage.setItem('kajaSessionRole', role);
            return { ...prev, user: { ...prev.user, ...usuario }, role };
          });
        }
      })
      .catch(() => {
        /* 401 ya disparo kaja:unauthorized (logout general); otros errores
           de red no deben cerrar la sesion. */
      });
    return () => {
      vivo = false;
    };
  }, [state.token]);

  const companyLogin = useCallback(async (nit: string, password: string) => {
    let res;
    try {
      res = await api.auth.companyLogin(nit, password);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 401) throw new Error('NIT o contraseña de empresa incorrectos.');
      if (status === 403) throw new Error('La empresa está desactivada. Contacta al desarrollador.');
      if (error instanceof Error && error.message) throw error;
      throw new Error('No se pudo validar la empresa. Intenta de nuevo.');
    }
    const empresa = res.empresa;
    localStorage.setItem('empresaSession', JSON.stringify(empresa));
    setCompanyValidated(true);
    setState((prev) => ({ ...prev, empresa }));
    return empresa;
  }, []);

  const login = useCallback(
    async (usuario: string, password: string, rolSeleccionado?: string, mfaCode?: string) => {
      let res;
      try {
        res = await api.auth.login(usuario, password, mfaCode);
      } catch (error) {
        const apiError = error as { status?: number; codigo?: string; message?: string };
        if (apiError.codigo === 'MFA_REQUERIDO') throw new Error('MFA_REQUERIDO');
        const status = apiError?.status;
        if (status === 401) throw new Error('Usuario o contraseña incorrectos.');
        if (status === 403) throw new Error('Tu acceso está desactivado. Contacta al administrador.');
        if (error instanceof Error && error.message) throw error;
        throw new Error('No se pudo iniciar sesión. Intenta de nuevo.');
      }
      const loggedUser = res.usuario || ({} as SessionUser);
      const userRole = String(loggedUser.rol || '').toUpperCase();
      const selected = String(rolSeleccionado || '').toUpperCase();

      /* El selector de rol es una verificacion de UX: el rol real lo manda el
         backend. (Antes habia un bypass por nombre de usuario 'developer' que
         permitia entrar con cualquier rol seleccionado.) */
      const coincide =
        !selected ||
        selected === userRole ||
        (selected === 'DESARROLLADOR' && userRole === 'DEVELOPER') ||
        (selected === 'DEVELOPER' && userRole === 'DESARROLLADOR');

      if (!coincide) {
        throw new Error(
          `El rol seleccionado no coincide con el usuario. Tu rol asignado es ${userRole}.`
        );
      }

      const empresa = (loggedUser.empresa || null) as Empresa | null;
      localStorage.removeItem('kajaGuestMode');
      localStorage.setItem('token', res.token);
      localStorage.setItem('kajaSessionRole', userRole || selected);
      localStorage.setItem('kajaSessionUser', JSON.stringify(loggedUser));
      localStorage.setItem(
        'empresaSession',
        JSON.stringify(empresa || { nombre: 'Empresa activa' })
      );

      setCompanyValidated(false);
      setState({
        token: res.token,
        user: loggedUser,
        empresa,
        role: (userRole || selected) as Rol,
        isGuest: false
      });

      return loggedUser;
    },
    []
  );

  const guestLogin = useCallback(() => {
    localStorage.removeItem('token');
    /* P1.7: el invitado parte limpio: sin empresa, sin usuario y sin el
       cache de productos de la sesion anterior. */
    localStorage.removeItem('empresaSession');
    localStorage.removeItem('kajaProductos');
    localStorage.removeItem('kajaSessionUser');
    localStorage.setItem('kajaGuestMode', '1');
    localStorage.setItem('kajaSessionRole', 'INVITADO');
    setCompanyValidated(false);
    setState({
      token: null,
      user: null,
      empresa: null,
      role: 'INVITADO',
      isGuest: true
    });
  }, []);

  const resetCompany = useCallback(() => {
    localStorage.removeItem('empresaSession');
    setCompanyValidated(false);
    setState((prev) => ({ ...prev, empresa: null }));
  }, []);

  const roleUpper = String(state.role || '').toUpperCase();
  const isPrivileged = ROLES_PRIVILEGIADOS.includes(roleUpper);
  const isDeveloper = roleUpper === 'DESARROLLADOR' || roleUpper === 'DEVELOPER';
  const isPro = String(state.empresa?.plan || 'FREE').toUpperCase() === 'PRO';

  /* El plan de la empresa cambia desde la seccion Desarrollador: se refleja
     al instante en el badge PRO, en Turnos y en el resto de la sesion. */
  const patchEmpresa = useCallback((patch: Partial<Empresa>) => {
    setState((prev) => {
      if (!prev.empresa) return prev;
      const actualizada = { ...prev.empresa, ...patch };
      localStorage.setItem('empresaSession', JSON.stringify(actualizada));

      const usuario = prev.user ? { ...prev.user, empresa: actualizada } : prev.user;
      if (usuario) localStorage.setItem('kajaSessionUser', JSON.stringify(usuario));

      return { ...prev, empresa: actualizada, user: usuario };
    });
  }, []);

  /* Solo el desarrollador puede simular una empresa PRO para probar funcionalidades.
     Esto actualiza la empresa en memoria y en localStorage, permitiendo probar
     Turnos y otras funcionalidades PRO sin cambiar datos reales. */
  const simulatePro = useCallback((empresa: Empresa | null) => {
    setState((prev) => {
      if (!isDeveloper) return prev;
      if (!empresa) {
        // Reset to developer mode (no empresa)
        localStorage.removeItem('empresaSession');
        const usuario = prev.user ? { ...prev.user, empresa: null } : prev.user;
        if (usuario) localStorage.setItem('kajaSessionUser', JSON.stringify(usuario));
        return { ...prev, empresa: null, user: usuario };
      }
      const empresaPro: Empresa = { ...empresa, plan: 'PRO', plan_vence: null, limite_usuarios: 999 };
      localStorage.setItem('empresaSession', JSON.stringify(empresaPro));
      const usuario = prev.user ? { ...prev.user, empresa: empresaPro } : prev.user;
      if (usuario) localStorage.setItem('kajaSessionUser', JSON.stringify(usuario));
      return { ...prev, empresa: empresaPro, user: usuario };
    });
  }, [isDeveloper]);

  const can = useCallback(
    (permiso: string) => {
      if (state.isGuest) {
        return ['PRODUCTO_VER', 'REPORTE_VER', 'CATEGORIA_VER'].includes(permiso);
      }
      if (isPrivileged) return true;
      const permisos = state.user?.permisos;
      return Array.isArray(permisos) && permisos.includes(permiso);
    },
    [state.isGuest, state.user, isPrivileged]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      companyValidated,
      companyLogin,
      login,
      guestLogin,
      logout,
      resetCompany,
      can,
      isPrivileged,
      isDeveloper,
      isPro,
      patchEmpresa,
      simulatePro
    }),
    [state, companyValidated, companyLogin, login, guestLogin, logout, resetCompany, can, isPrivileged, isDeveloper, isPro, patchEmpresa, simulatePro]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
