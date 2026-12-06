/* =========================================================================
   COLA DE VENTAS OFFLINE (IndexedDB)
   -------------------------------------------------------------------------
   Cuando el POS no puede alcanzar la API (internet caido o red completa caida),
   la venta se guarda AQUI con un client_uuid generado en el navegador y se
   reenvia cuando la conexion vuelve. El backend usa ese client_uuid como
   idempotencia: un reenvio nunca crea una factura duplicada ni descuenta
   stock dos veces.

   Estados de cada venta encolada:
     PENDIENTE  esperando conexion (o reintento fallido transitorio)
     ENVIADA    POST en curso ahora mismo
     CONFIRMADA el backend la registro (quedan como historial local)
     CONFLICTO  el backend la rechazo (validacion/stock): requiere revision
                manual del cajero; NO se reintenta sola.

   El almacen es sobreviviente: un cierre de pestana o un apagon del PC no
   borra las ventas pendientes.
   ========================================================================= */

export type EstadoVentaOffline = 'PENDIENTE' | 'ENVIADA' | 'CONFIRMADA' | 'CONFLICTO';

export interface VentaOfflineItem {
  producto_id: number;
  cantidad: number;
  nombre?: string;
  precio?: number;
  /* snapshot de precio al momento de la venta: se reenvia como precio_unitario
     para que el total tras sincronizar coincida con el ticket local. */
  precio_unitario?: number;
}

export interface VentaOffline {
  client_uuid: string;
  items: VentaOfflineItem[];
  metodo_pago: string;
  pagos?: Array<{ metodo_pago: string; monto: number }>;
  caja: string;
  fecha_local: string; // ISO con hora local del cajero
  empresa_id?: number;
  usuario?: string;
  subtotal: number;
  iva: number;
  total: number;
  /* IVA seleccionable usado en el ticket local; se reenvia al sincronizar. */
  aplicar_iva?: boolean;
  iva_tasa?: number;
  estado: EstadoVentaOffline;
  intentos: number;
  ultimo_error?: string;
  venta_id?: number; // id real cuando el backend confirma
  numero_factura?: string;
}

const DB_NAME = 'kaja_offline';
const DB_VERSION = 1;
const STORE = 'ventas_pendientes';

export const EVENTO_COLA = 'kaja:cola-cambiada';

let dbPromise: Promise<IDBDatabase> | null = null;

function abrirDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'client_uuid' });
        store.createIndex('estado', 'estado', { unique: false });
        store.createIndex('fecha_local', 'fecha_local', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir la cola offline'));
  });
  return dbPromise;
}

function tx<T>(
  modo: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return abrirDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, modo);
        const req = run(transaction.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

/** Transaccion sin una unica request (varias operaciones). */
function txMulti(modo: IDBTransactionMode, run: (store: IDBObjectStore) => void): Promise<void> {
  return abrirDB().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(STORE, modo);
        run(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      })
  );
}

function notificarCambio(): void {
  window.dispatchEvent(new CustomEvent(EVENTO_COLA));
}

function ordenar(lista: VentaOffline[]): VentaOffline[] {
  return lista.sort((a, b) => String(a.fecha_local).localeCompare(String(b.fecha_local)));
}

/** Registra una venta localmente y avisa a la UI. */
export async function encolarVenta(venta: VentaOffline): Promise<void> {
  await tx('readwrite', (store) => store.put(venta));
  notificarCambio();
}

/** Todas las ventas guardadas (cualquier estado), ordenadas por hora. */
export async function listarCola(): Promise<VentaOffline[]> {
  const lista = await tx<VentaOffline[]>('readonly', (store) => store.getAll());
  return ordenar(Array.isArray(lista) ? lista : []);
}

/** Solo las que faltan por confirmar en el backend (PENDIENTE + ENVIADA). */
export async function listarPendientes(): Promise<VentaOffline[]> {
  const lista = await listarCola();
  return lista.filter((v) => v.estado === 'PENDIENTE' || v.estado === 'ENVIADA');
}

/** Cambia el estado de una venta y guarda el motivo del fallo si lo hay. */
export async function marcarVenta(
  clientUuid: string,
  cambios: Partial<VentaOffline>
): Promise<void> {
  const actual = await tx<VentaOffline | undefined>('readonly', (store) => store.get(clientUuid));
  if (!actual) return;
  await tx('readwrite', (store) => store.put({ ...actual, ...cambios, client_uuid: clientUuid }));
  notificarCambio();
}

/**
 * Ventas de HOY encoladas (PENDIENTE/ENVIADA/CONFLICTO) para que el reporte
 * diario local incluya lo que el servidor todavia no sabe.
 * `total` suma SOLO las pendientes (van a registrarse); los conflictos se
 * cuentan aparte porque el servidor los rechazo y no deben inflar el dia.
 */
export async function resumenColaHoy(hoyISO: string): Promise<{
  pendientes: number;
  conflictos: number;
  total: number;
  ventas: VentaOffline[];
}> {
  const lista = await listarCola();
  const delDia = lista.filter(
    (v) =>
      String(v.fecha_local).slice(0, 10) === hoyISO &&
      v.estado !== 'CONFIRMADA'
  );
  const pendientesLista = delDia.filter(
    (v) => v.estado === 'PENDIENTE' || v.estado === 'ENVIADA'
  );
  return {
    pendientes: pendientesLista.length,
    conflictos: delDia.filter((v) => v.estado === 'CONFLICTO').length,
    total: pendientesLista.reduce((suma, v) => suma + Number(v.total || 0), 0),
    ventas: delDia
  };
}

/** Limpia el historial local de ventas ya confirmadas (no las pendientes).
    NUNCA lanza: si el navegador no deja escribir (p. ej. sin espacio),
    no rompe la sincronización. La venta ya está en el backend; la
    idempotencia por client_uuid protege contra duplicados. */
export async function limpiarConfirmadas(): Promise<void> {
  try {
    const lista = await listarCola();
    const confirmadas = lista.filter((v) => v.estado === 'CONFIRMADA');
    if (!confirmadas.length) return;
    await txMulti('readwrite', (store) => {
      confirmadas.forEach((v) => store.delete(v.client_uuid));
    });
    notificarCambio();
  } catch {
    /* IndexedDB no disponible / sin espacio: no propagar; reintenta luego. */
  }
}

/** Suscripcion reactiva: devuelve el desuscribir. */
export function suscribirCola(cb: () => void): () => void {
  const handler = () => cb();
  window.addEventListener(EVENTO_COLA, handler);
  window.addEventListener('online', handler);
  return () => {
    window.removeEventListener(EVENTO_COLA, handler);
    window.removeEventListener('online', handler);
  };
}
