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

export interface AuthState {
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
  login: (usuario: string, password: string, rolSeleccionado?: string) => Promise<SessionUser>;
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
    setCompanyValidated(false);
    setState({ token: null, user: null, empresa: null, role: null, isGuest: false });
  }, []);

  /* El cliente HTTP emite este evento en cualquier 401. */
  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('kaja:unauthorized', onUnauthorized);
    return () => window.removeEventListener('kaja:unauthorized', onUnauthorized);
  }, [logout]);

  const companyLogin = useCallback(async (nit: string, password: string) => {
    const res = await api.auth.companyLogin(nit, password);
    const empresa = res.empresa;
    localStorage.setItem('empresaSession', JSON.stringify(empresa));
    setCompanyValidated(true);
    setState((prev) => ({ ...prev, empresa }));
    return empresa;
  }, []);

  const login = useCallback(
    async (usuario: string, password: string, rolSeleccionado?: string) => {
      const res = await api.auth.login(usuario, password);
      const loggedUser = res.usuario || ({} as SessionUser);
      const userRole = String(loggedUser.rol || '').toUpperCase();
      const userName = usuario.trim().toLowerCase();
      const isDeveloperUser = userName === 'developer' || userName === 'desarrollador';
      const isAllowedDeveloper =
        (userRole === 'DESARROLLADOR' || userRole === 'DEVELOPER') && isDeveloperUser;
      const selected = String(rolSeleccionado || '').toUpperCase();
      const isAllowedRole =
        !selected ||
        selected === userRole ||
        (selected === 'DESARROLLADOR' && userRole === 'DEVELOPER') ||
        isAllowedDeveloper;

      if (!isAllowedRole) {
        throw new Error('El rol seleccionado no coincide con el usuario real del sistema.');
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
