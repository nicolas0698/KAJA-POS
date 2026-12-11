/* =========================================================================
   SINCRONIZACION DE LA COLA OFFLINE
   -------------------------------------------------------------------------
   Reenvia al backend las ventas guardadas en IndexedDB cuando hay conexion.

   Disparadores:
   - evento `online` del navegador
   - pestaÃ±a vuelve a primer plano (visibilitychange)
   - reintento periodico con backoff mientras haya pendientes

   Reglas de reintento:
   - Sin red / API_NO_DISPONIBLE  -> se queda PENDIENTE, reintenta después.
   - 401 (JWT vencido)           -> se queda PENDIENTE; NO se pierde nada.
                                    El cajero vuelve a entrar y el sync
                                    reintenta con su token nuevo.
   - 4xx de validacion (400/409
     salvo duplicado)             -> CONFLICTO: requiere revision humana,
                                    el servidor ya dijo que no puede
                                    aplicarla tal cual (p.ej. stock).
   - 200/201 (o duplicada)       -> CONFIRMADA con el id real de la factura.

   La idempotencia del backend (client_uuid) garantiza que reintentar
   N veces nunca duplique la venta ni el descuento de stock.
   ========================================================================= */

import { api, ApiError } from '../api';
import { limpiarConfirmadas, listarPendientes, marcarVenta, type VentaOffline } from './cola';

export const EVENTO_SYNC = 'kaja:sync-estado';

export interface EstadoSync {
  sincronizando: boolean;
  pendientes: number;
  ultimoResultado?: string;
}

const BACKOFF_MAX_MS = 60_000;
const BACKOFF_BASE_MS = 5_000;

let sincronizando = false;
let intento = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let iniciado = false;

function emitir(estado: Partial<EstadoSync>): void {
  window.dispatchEvent(
    new CustomEvent<Partial<EstadoSync>>(EVENTO_SYNC, { detail: estado })
  );
}

function programarReintento(): void {
  if (timer) clearTimeout(timer);
  const espera = Math.min(BACKOFF_BASE_MS * 2 ** intento, BACKOFF_MAX_MS);
  timer = setTimeout(() => {
    timer = null;
    void sincronizarCola();
  }, espera);
}

function esSinRed(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 0 || error.codigo === 'API_NO_DISPONIBLE';
  }
  return true; // fallo de red sin formato ApiError
}

/** Envio de una venta puntual. Lanza para que el llamador clasifique. */
async function enviar(venta: VentaOffline): Promise<void> {
  await api.ventas.crear(
    venta.items.map((item) => ({
      producto_id: item.producto_id,
      cantidad: item.cantidad,
      /* snapshot de precio: total tras sincronizar == ticket local */
      precio_unitario: item.precio_unitario ?? item.precio
    })),
    venta.metodo_pago,
    venta.caja,
    venta.pagos,
    venta.client_uuid,
    /* IVA seleccionable: el backend no lo pone automaticamente; default false. */
    venta.aplicar_iva ?? false,
    venta.iva_tasa
  );
}

/**
 * Recorre la cola en orden (mas antigua primero) y intenta enviar cada venta.
 * Devuelve cuantas quedaron pendientes al terminar.
 */
export async function sincronizarCola(): Promise<number> {
  if (sincronizando) return -1;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    emitir({ sincronizando: false, pendientes: -1 });
    return -1;
  }

  sincronizando = true;
  emitir({ sincronizando: true });
  let quedan = 0;

  try {
    const pendientes = await listarPendientes();
    emitir({ pendientes: pendientes.length });

    for (const venta of pendientes) {
      try {
        await marcarVenta(venta.client_uuid, { estado: 'ENVIADA' });
        await enviar(venta);
        await marcarVenta(venta.client_uuid, {
          estado: 'CONFIRMADA',
          intentos: venta.intentos + 1,
          ultimo_error: undefined
        });
        intento = 0;
      } catch (error) {
        const intentos = venta.intentos + 1;

        if (error instanceof ApiError && error.status === 401) {
          /* JWT vencido: la venta NO se toca, se reintenta en cuanto haya
             sesion valida otra vez. Nunca se descarta por esto. */
          await marcarVenta(venta.client_uuid, {
            estado: 'PENDIENTE',
            intentos,
            ultimo_error: 'Sesion expirada: vuelve a entrar y la venta se enviara sola'
          });
          quedan += 1;
          continue;
        }

        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          /* Rechazo del servidor (stock insuficiente, datos invalidos): un
             reintento automatico no lo va a arreglar. Se marca CONFLICTO para
             que el cajero lo revise; la venta sigue guardada. */
          await marcarVenta(venta.client_uuid, {
            estado: 'CONFLICTO',
            intentos,
            ultimo_error: error.message
          });
          continue;
        }

        /* Sin red o error del servidor: se mantiene PENDIENTE y se reintenta. */
        await marcarVenta(venta.client_uuid, {
          estado: 'PENDIENTE',
          intentos,
          ultimo_error: esSinRed(error) ? 'Sin conexion con la API' : String((error as Error)?.message || error)
        });
        quedan += 1;
      }
    }
  } catch {
    /* IndexedDB no disponible u otro fallo del entorno: se reintenta luego. */
    quedan = -1;
  } finally {
    sincronizando = false;
    intento += 1;
    /* Podar historial CONFIRMADA para que IndexedDB/LevelDB no crezca
       indefinidamente y no llene el disco (FILE_ERROR_NO_SPACE). No toca
       pendientes ni conflictos. */
    await limpiarConfirmadas().catch(() => undefined);
    emitir({ sincronizando: false, pendientes: quedan });
  }

  if (quedan > 0) programarReintento();
  return quedan;
}

/** Arranca los escuchadores. Idempotente (seguro llamar en cada render). */
export function iniciarSync(): () => void {
  if (iniciado) return () => undefined;
  iniciado = true;

  const alVolver = () => {
    intento = 0;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    void sincronizarCola();
  };

  const alVisible = () => {
    if (document.visibilityState === 'visible') alVolver();
  };

  window.addEventListener('online', alVolver);
  document.addEventListener('visibilitychange', alVisible);

  /* Primer intento por si la pagina abrio con ventas de una sesion anterior. */
  if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
    void sincronizarCola();
  }

  return () => {
    window.removeEventListener('online', alVolver);
    document.removeEventListener('visibilitychange', alVisible);
    if (timer) clearTimeout(timer);
    timer = null;
    iniciado = false;
  };
}

