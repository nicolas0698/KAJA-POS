/* Snapshot del catalogo para el Service Worker (ver public/sw.js).
   Cada vez que el POS carga productos con exito, se guarda una copia en el
   cache `kaja-snapshot-productos` para que el SW pueda servirla cuando la
   red este caida. Es solo lectura: nunca interfiere con la peticion real. */

const SNAPSHOT_CACHE = 'kaja-snapshot-productos';

export async function guardarSnapshotProductos(url: string, datos: unknown): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(SNAPSHOT_CACHE);
    await cache.put(
      url,
      new Response(JSON.stringify(datos), {
        headers: { 'Content-Type': 'application/json' }
      })
    );
  } catch {
    // Cache no disponible (navegador sin SW, modo privado): no es critico.
  }
}
