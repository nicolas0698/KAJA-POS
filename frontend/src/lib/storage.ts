/* =========================================================================
   ALMACENAMIENTO SEGURO (localStorage / IndexedDB compañero)
   -------------------------------------------------------------------------
   En navegadores con el disco lleno, `localStorage.setItem` lanza
   `FILE_ERROR_NO_SPACE` (LevelDB `.ldb` / `WritableFileAppend`) y antes eso
   reventaba la app con `Uncaught (in promise)`. Estas funciones NUNCA
   lanzan: devuelven false / null. No libera disco (eso es del sistema),
   pero evita que la app se caiga; la sesión vive en memoria igualmente.
   NO se usa para datos críticos no recuperables; no oculta errores del
   backend ni de credenciales.
   ========================================================================= */

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** @returns true si se pudo escribir; false si el navegador no deja (p. ej. sin espacio). */
export function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    /* FILE_ERROR_NO_SPACE / QuotaExceededError / SecurityError: no romper la app. */
    return false;
  }
}

export function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}

export function safeJsonGet<T>(key: string): T | null {
  const raw = safeGet(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function safeJsonSet(key: string, value: unknown): boolean {
  try {
    return safeSet(key, JSON.stringify(value));
  } catch {
    return false;
  }
}
