import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Preventa, PreventaDetalle, Producto } from '../../lib/types';
import { formatMoney, toNumber } from '../../lib/format';
import { calcularSubtotal, calcularTotales, ivaTasaEmpresa, leerAplicarIva, parseCOP, roundCOP, TOLERANCIA_PAGO } from '../../lib/money';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Badge, Button, Modal, Select, Spinner, useToast } from '../components/ui';
import { InvoiceTicket } from '../components/InvoiceTicket';
import { PrintFormatSelect } from '../components/PrintFormatSelect';
import { printPrefactura } from '../../lib/prefactura';
import { printInvoice } from '../../lib/invoice';
import type { Venta } from '../../lib/types';

const METODOS_PAGO = ['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'TRANSFERENCIA', 'TARJETA', 'BANCOLOMBIA'] as const;
const MAX_MESAS = 12;

interface EditItem {
  producto_id: number;
  codigo: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  stock?: number;
}

export function PreventaPage() {
  const { empresa, user, isGuest, isPrivileged, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const puedeVer = !isGuest && (isPrivileged || can('PREVENTA_VER'));
  const puedeCrear = !isGuest && (isPrivileged || can('PREVENTA_CREAR'));
  const puedeCerrar = !isGuest && (isPrivileged || can('PREVENTA_CERRAR'));

  const mesasQuery = useQuery({
    queryKey: ['preventas', 'mesas'],
    queryFn: api.preventas.mesas,
    enabled: puedeVer,
    staleTime: 5_000
  });
  const productosQuery = useProducts(!isGuest);
  const productos = useMemo(
    () => (productosQuery.data || []).filter((p) => Number(p.activo ?? 1) === 1),
    [productosQuery.data]
  );

  const [preventa, setPreventa] = useState<Preventa | null>(null);
  const [items, setItems] = useState<EditItem[]>([]);
  const [notas, setNotas] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [metodoPago, setMetodoPago] = useState<string>('EFECTIVO');
  /* IVA preactivado en mesa: la casilla arranca ACTIVADA; el cajero la desactiva con un clic. */
  /* IVA APAGADO POR DEFECTO: se activa con un clic cuando la preventa
     lleva impuesto. */
  const [aplicarIva, setAplicarIva] = useState<boolean>(false);
  /* Pago mixto en mesas. */
  const [usarPagosMixtos, setUsarPagosMixtos] = useState(false);
  const [pagosMixtos, setPagosMixtos] = useState<Array<{ metodo_pago: string; monto: string }>>([
    { metodo_pago: 'EFECTIVO', monto: '' }
  ]);
  const [guardando, setGuardando] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [cerrarOpen, setCerrarOpen] = useState(false);
  /* Factura en pantalla tras cerrar. */
  const [ultimaVenta, setUltimaVenta] = useState<Partial<Venta> | null>(null);
  const [facturaOpen, setFacturaOpen] = useState(false);

  const mesas = mesasQuery.data?.data || [];
  const maxMesas = mesasQuery.data?.max_mesas || MAX_MESAS;

  const invalidar = async () => {
    queryClient.invalidateQueries({ queryKey: ['preventas'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'list'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'daily'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'daily-resumen'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    await queryClient.refetchQueries({ queryKey: ['sales'], type: 'active' });
  };

  const cajeroLabel = user?.nombre || user?.username || (user as { usuario?: string } | null)?.usuario || 'Cajero';

  /* Totales con el MISMO nucleo que el backend: total mostrado == total cobrado. */
  const ivaTasa = ivaTasaEmpresa(empresa);
  const subtotal = useMemo(
    () => calcularSubtotal(items.map((i) => ({ precio_unitario: i.precio_unitario, cantidad: i.cantidad }))),
    [items]
  );
  const { iva, total } = calcularTotales({ subtotal, ivaTasa, aplicarIva });
  const ivaTasaMostrada = aplicarIva ? ivaTasa : 0;
  const sumaPagosMixtos = useMemo(
    () => roundCOP(pagosMixtos
      .filter((pago) => parseCOP(pago.monto) > 0)
      .reduce((acc, pago) => acc + parseCOP(pago.monto), 0)),
    [pagosMixtos]
  );
  const diferenciaPagosMixtos = roundCOP(sumaPagosMixtos - roundCOP(total));

  const cargarPreventa = (p: Preventa) => {
    setPreventa(p);
    setNotas(p.notas || '');
    /* Registro guardado con IVA sigue con IVA; si el campo no existe
       (registros viejos), arranca SIN IVA como el resto del sistema. */
    setAplicarIva(leerAplicarIva(p.aplicar_iva, false));
    setItems(
      (p.detalles || []).map((d: PreventaDetalle) => ({
        producto_id: Number(d.producto_id),
        codigo: d.codigo,
        nombre_producto: d.nombre_producto,
        cantidad: Number(d.cantidad),
        precio_unitario: Number(d.precio_unitario)
      }))
    );
  };

  const abrirMesa = async (numero: number) => {
    if (!puedeCrear) { toast.warn('Tu rol no tiene permiso para abrir preventa'); return; }
    try {
      const r = await api.preventas.abrirMesa(numero);
      cargarPreventa(r.data);
      invalidar();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo abrir la mesa'); }
  };

  const agregarProducto = (p: Producto) => {
    const id = Number(p.id);
    setItems((prev) => {
      const existente = prev.find((i) => i.producto_id === id);
      if (existente) return prev.map((i) => (i.producto_id === id ? { ...i, cantidad: i.cantidad + 1 } : i));
      return [...prev, { producto_id: id, codigo: p.codigo || '', nombre_producto: p.nombre, cantidad: 1, precio_unitario: toNumber(p.precio), stock: toNumber(p.stock) }];
    });
  };

  const cambiarCantidad = (id: number, cantidad: number) =>
    setItems((prev) => prev.map((i) => (i.producto_id === id ? { ...i, cantidad: Math.max(1, Math.trunc(cantidad || 1)) } : i)));
  const cambiarPrecio = (id: number, precio: number) =>
    setItems((prev) => prev.map((i) => (i.producto_id === id ? { ...i, precio_unitario: Math.max(0, Math.round(precio || 0)) } : i)));
  const quitar = (id: number) => setItems((prev) => prev.filter((i) => i.producto_id !== id));

  const payloadItems = () => items.map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad, precio_unitario: i.precio_unitario }));

  /* PREFACTURA antes de cerrar: sin crear venta ni tocar stock. */
  const imprimirPrefactura = () => {
    if (!preventa) return;
    const ok = printPrefactura(
      { ...preventa, subtotal, iva, total, iva_tasa: aplicarIva ? ivaTasa : 0, aplicar_iva: aplicarIva ? 1 : 0, detalles: items.map((i) => ({ id: i.producto_id, producto_id: i.producto_id, codigo: i.codigo, nombre_producto: i.nombre_producto, cantidad: i.cantidad, precio_unitario: i.precio_unitario, subtotal: i.precio_unitario * i.cantidad })) },
      empresa,
      cajeroLabel,
      { items: items.map((i) => ({ producto_id: i.producto_id, codigo: i.codigo, nombre_producto: i.nombre_producto, cantidad: i.cantidad, precio_unitario: i.precio_unitario })), metodo_pago: metodoPago, caja: 'Caja principal', empresa_id: preventa.empresa_id }
    );
    if (!ok) toast.warn('El navegador bloqueó la ventana de impresión. Habilita las ventanas emergentes.');
  };

  /* Imprimir la factura ya generada. */
  const imprimirVenta = () => {
    if (!ultimaVenta) return;
    if (!printInvoice(ultimaVenta, empresa, cajeroLabel)) toast.warn('El navegador bloqueó la ventana de impresión.');
  };

  const guardar = async () => {
    if (!preventa) return;
    setGuardando(true);
    try {
      const r = await api.preventas.editar(preventa.id, { items: payloadItems(), notas, aplicar_iva: aplicarIva });
      cargarPreventa(r.data);
      invalidar();
      toast.ok('Preventa guardada');
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo guardar'); }
    finally { setGuardando(false); }
  };

  const cerrar = async () => {
    if (!preventa) return;

    setCerrando(true);
    try {
      const guardada = await api.preventas.editar(preventa.id, { items: payloadItems(), notas, aplicar_iva: aplicarIva });

      /* Pago mixto: la suma de los pagos debe ser igual al total de la mesa.
         SIN DECIMALES (COP entero); filas vacias / montos que redondean a 0 se
         ignoran; no se exige contar filas. Se revalida contra el `total`
         RECALCULADO por el servidor (`guardada.data.total`) == total mostrado. */
      const totalServer = roundCOP(Number(guardada.data.total ?? total));
      let pagos: Array<{ metodo_pago: string; monto: number }> | undefined;
      if (usarPagosMixtos) {
        pagos = pagosMixtos
          .filter((pago) => parseCOP(pago.monto) > 0)
          .map((pago) => ({ metodo_pago: pago.metodo_pago, monto: parseCOP(pago.monto) }));
        const suma = roundCOP(pagos.reduce((acc, pago) => acc + pago.monto, 0));
        if (!pagos.length || Math.abs(suma - totalServer) > TOLERANCIA_PAGO) {
          const diferencia = roundCOP(suma - totalServer);
          const detalle = diferencia > 0
            ? `Sobra ${formatMoney(diferencia)}.`
            : diferencia < 0
              ? `Falta ${formatMoney(Math.abs(diferencia))}.`
              : 'Agrega al menos un medio de pago.';
          toast.warn(`La suma de los pagos debe ser igual al total de la mesa. ${detalle}`);
          return; // `finally` apaga `cerrando`
        }
      }

      const r = await api.preventas.cerrar(preventa.id, {
        metodo_pago: usarPagosMixtos ? 'MIXTO' : metodoPago,
        pagos,
        caja: 'Caja principal',
        aplicar_iva: aplicarIva
      });
      toast.ok(`Venta realizada${r.venta?.numero_factura ? ` · ${r.venta.numero_factura}` : ''}`);
      /* Mostrar factura en pantalla + imprimible al cerrar. */
      setUltimaVenta({ ...(r.venta as Venta) });
      setFacturaOpen(true);
      setCerrarOpen(false);
      setPreventa(null);
      setItems([]);
      setNotas('');
      setUsarPagosMixtos(false);
      setPagosMixtos([{ metodo_pago: 'EFECTIVO', monto: '' }]);
      await invalidar();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo cerrar (revisa inconsistencias de stock/producto)'); }
    finally { setCerrando(false); }
  };

  const cancelar = async () => {
    if (!preventa) return;
    if (!window.confirm('¿Cancelar esta preventa? No afecta el inventario.')) return;
    try {
      await api.preventas.cancelar(preventa.id);
      setPreventa(null); setItems([]); setNotas(''); invalidar(); toast.ok('Preventa cancelada');
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo cancelar'); }
  };

  const productosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = q ? productos.filter((p) => p.nombre.toLowerCase().includes(q) || (p.codigo || '').toLowerCase().includes(q)) : productos;
    return lista.slice(0, 30);
  }, [productos, busqueda]);

  if (!puedeVer) {
    return <div className="kaja-panel p-6 text-sm text-red-200">Sin permiso <b>PREVENTA_VER</b>.</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Facturas de preventa por mesa</h1>
          <p className="text-sm text-slate-400">Hasta {maxMesas} mesas · editable antes de cerrar · el stock se descuenta solo al cerrar.</p>
        </div>
        {preventa ? <Badge tone="gold">{preventa.numero_preventa}</Badge> : null}
      </div>

      {/* GRID DE MESAS */}
      {!preventa ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {mesas.map((m) => {
            const abierta = m.preventa_abierta;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => void abrirMesa(m.numero)}
                disabled={!puedeCrear}
                className={`kaja-panel flex flex-col gap-1 p-4 text-left transition hover:border-kaja-blue/60 disabled:opacity-60 ${
                  abierta ? 'border-kaja-yellow/50' : ''
                }`}
              >
                <span className="text-base font-bold text-white">{m.nombre || `Mesa ${m.numero}`}</span>
                <span className="text-[11px] text-slate-400">Mesa {m.numero}</span>
                {abierta ? (
                  <Badge tone="gold">Abierta · {formatMoney(abierta.total)}</Badge>
                ) : (
                  <span className="text-[11px] text-slate-500">Libre</span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          {/* AGREGAR PRODUCTOS */}
          <section className="kaja-panel p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                {preventa.mesa_nombre || `Mesa ${preventa.mesa_numero}`}
              </h2>
              <Button variant="secondary" size="sm" onClick={() => { setPreventa(null); setItems([]); }}>← Mesas</Button>
            </div>
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar producto…"
              className="mb-3 h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white"
            />
            <div className="max-h-[45vh] space-y-1 overflow-y-auto">
              {productosFiltrados.map((p) => (
                <button key={p.id} type="button" onClick={() => agregarProducto(p)} disabled={!puedeCrear}
                  className="flex w-full items-center justify-between gap-2 rounded border border-slate-700/60 px-3 py-2 text-left text-sm hover:border-kaja-blue/60 disabled:opacity-60">
                  <span className="truncate">{p.nombre}</span>
                  <span className="text-xs text-slate-400">Stock {toNumber(p.stock)} · {formatMoney(p.precio)}</span>
                </button>
              ))}
            </div>
          </section>

          {/* EDITOR EDITABLE */}
          <section className="kaja-panel p-4">
            <h2 className="mb-3 text-base font-bold text-white">Detalle (editable)</h2>
            {items.length === 0 ? (
              <p className="text-sm text-slate-500">Sin productos. Agrega para armar la preventa.</p>
            ) : (
              <ul className="space-y-2">
                {items.map((i) => (
                  <li key={i.producto_id} className="rounded border border-slate-700/60 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-white">{i.nombre_producto}</span>
                      <button type="button" onClick={() => quitar(i.producto_id)} className="text-red-300 hover:text-red-200" aria-label="Quitar">✕</button>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs">
                      <button type="button" onClick={() => cambiarCantidad(i.producto_id, i.cantidad - 1)} className="h-7 w-7 rounded border border-slate-600">-</button>
                      <input type="number" min={1} value={i.cantidad} onChange={(e) => cambiarCantidad(i.producto_id, Number(e.target.value))}
                        className="h-7 w-16 rounded border border-slate-600 bg-slate-950 px-1 text-center text-white" />
                      <button type="button" onClick={() => cambiarCantidad(i.producto_id, i.cantidad + 1)} className="h-7 w-7 rounded border border-slate-600">+</button>
                      <span className="ml-auto flex items-center gap-1 text-slate-400">
                        $<input type="number" min={0} step={1} value={i.precio_unitario} onChange={(e) => cambiarPrecio(i.producto_id, Number(e.target.value))}
                          className="h-7 w-20 rounded border border-slate-600 bg-slate-950 px-1 text-right text-white" />
                      </span>
                    </div>
                    {i.stock != null && i.cantidad > i.stock ? (
                      <p className="mt-1 text-[11px] text-amber-300">⚠ cantidad &gt; stock disponible ({i.stock}); se revalida al cerrar.</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}

            <textarea value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Notas…" rows={2}
              className="mt-3 w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-sm text-white" />

            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between text-slate-300"><span>Subtotal</span><span>{formatMoney(subtotal)}</span></div>
              <div className="flex justify-between text-slate-300"><span>{aplicarIva ? `IVA (${ivaTasaMostrada}%)` : 'Sin IVA'}</span><span>{formatMoney(iva)}</span></div>
              <div className="flex justify-between text-base font-bold text-white"><span>{aplicarIva ? `Total con IVA (${ivaTasaMostrada}%)` : 'Total sin IVA'}</span><span>{formatMoney(total)}</span></div>
            </div>

            {/* BOTON IVA SELECCIONABLE EN MESA: no se pone automaticamente */}
            <button
              type="button"
              aria-pressed={aplicarIva}
              disabled={!puedeCrear}
              onClick={() => setAplicarIva((v) => !v)}
              className={`mt-3 flex w-full items-center justify-between gap-2 rounded border px-3 py-2 text-xs font-bold uppercase tracking-wide transition disabled:opacity-60 ${
                aplicarIva
                  ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300'
                  : 'border-slate-600/70 bg-slate-950/40 text-slate-300 hover:border-kaja-blue/60'
              }`}
            >
              <span className="flex items-center gap-2">
                <i className={`fa-solid ${aplicarIva ? 'fa-circle-check' : 'fa-circle'}`} aria-hidden="true" />
                {aplicarIva ? 'IVA aplicado' : 'Aplicar IVA'}
              </span>
              <span className="font-mono">{ivaTasa}%</span>
            </button>

            <div className="mt-3 grid gap-2">
              <PrintFormatSelect className="justify-center" />
              <Button variant="secondary" loading={guardando} disabled={!puedeCrear} onClick={() => void guardar()}>Guardar (no descuenta stock)</Button>
              <Button variant="secondary" disabled={items.length === 0} onClick={imprimirPrefactura}>
                <i className="fa-solid fa-print" aria-hidden="true" /> Imprimir prefactura
              </Button>
              <Button variant="gold" disabled={!puedeCerrar || items.length === 0} onClick={() => setCerrarOpen(true)}>Cerrar / cobrar</Button>
              <Button variant="danger" disabled={!puedeCrear} onClick={() => void cancelar()}>Cancelar preventa</Button>
            </div>
          </section>
        </div>
      )}

      {/* CERRAR */}
      <Modal open={cerrarOpen} title="Cerrar preventa / cobrar" onClose={() => setCerrarOpen(false)} size="md"
        footer={<>
          <Button variant="secondary" onClick={() => setCerrarOpen(false)}>Volver</Button>
          <Button variant="gold" loading={cerrando} onClick={() => void cerrar()}>Confirmar cierre</Button>
        </>}>
        <div className="space-y-3 text-sm">
          <p className="text-slate-300">Al cerrar se crea la factura <b>EMITIDA</b> y se <b>descuenta el stock una sola vez</b>. Se revalida stock/producto; si hay inconsistencias se bloquea.</p>
          <Select label="Medio de pago" value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)}
            disabled={usarPagosMixtos}>
            {METODOS_PAGO.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>

          {/* PAGO MIXTO EN MESAS */}
          <div className="rounded border border-slate-700/60 bg-slate-950/40 p-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={usarPagosMixtos}
                onChange={(event) => setUsarPagosMixtos(event.target.checked)}
              />
              Pago mixto (varios medios)
            </label>
            {usarPagosMixtos ? (
              <div className="mt-2 space-y-2">
                {pagosMixtos.map((pago, indice) => (
                  <div key={indice} className="flex gap-2">
                    <select
                      value={pago.metodo_pago}
                      onChange={(event) =>
                        setPagosMixtos((prev) =>
                          prev.map((item, i) => i === indice ? { ...item, metodo_pago: event.target.value } : item)
                        )
                      }
                      className="h-9 rounded border border-slate-600/70 bg-slate-950/60 px-2 text-xs text-white"
                    >
                      {METODOS_PAGO.map((metodo) => <option key={metodo} value={metodo}>{metodo}</option>)}
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pago.monto}
                      onChange={(event) =>
                        setPagosMixtos((prev) =>
                          prev.map((item, i) => i === indice ? { ...item, monto: event.target.value } : item)
                        )
                      }
                      placeholder="Monto"
                      className="h-9 min-w-0 flex-1 rounded border border-slate-600/70 bg-slate-950/60 px-2 text-right text-sm font-mono text-white"
                    />
                    {pagosMixtos.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setPagosMixtos((prev) => prev.filter((_, i) => i !== indice))}
                        className="rounded px-2 text-slate-400 hover:text-red-300"
                        aria-label="Quitar medio de pago"
                      >
                        <i className="fa-solid fa-xmark" />
                      </button>
                    ) : null}
                  </div>
                ))}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setPagosMixtos((prev) => [...prev, { metodo_pago: 'BANCOLOMBIA', monto: '' }])}
                    className="text-[11px] font-semibold text-kaja-blue hover:underline"
                  >
                    + Agregar medio
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Suma: {formatMoney(sumaPagosMixtos)} / {formatMoney(roundCOP(total))}
                  </span>
                </div>
                <div className={`mt-2 rounded border px-3 py-2 text-xs font-semibold ${
                  diferenciaPagosMixtos === 0 && sumaPagosMixtos > 0
                    ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300'
                    : diferenciaPagosMixtos > 0
                      ? 'border-amber-500/60 bg-amber-950/40 text-amber-300'
                      : 'border-slate-600/70 bg-slate-950/40 text-slate-300'
                }`}>
                  {diferenciaPagosMixtos === 0 && sumaPagosMixtos > 0
                    ? 'Coincide con el total: puede generar la factura.'
                    : diferenciaPagosMixtos > 0
                      ? `Sobra ${formatMoney(diferenciaPagosMixtos)} sobre el total.`
                      : diferenciaPagosMixtos < 0
                        ? `Falta ${formatMoney(Math.abs(diferenciaPagosMixtos))} para completar el total.`
                        : 'Ingresa los montos de los medios de pago.'}
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded border border-slate-700 px-3 py-2">
            <div className="flex justify-between"><span>{aplicarIva ? `Total con IVA (${ivaTasaMostrada}%)` : 'Total sin IVA'}</span><b className="text-white">{formatMoney(total)}</b></div>
            {usarPagosMixtos ? (
              <div className="mt-1 text-xs text-slate-400">
                {diferenciaPagosMixtos === 0
                  ? '✔️ Total de pagos mixtos coincide con el total de la mesa.'
                  : `⚠️ Ajustar pagos mixtos: diferencia de ${formatMoney(Math.abs(diferenciaPagosMixtos))}.`}
              </div>
            ) : null}
          </div>
        </div>
      </Modal>

      {/* FACTURA EN PANTALLA tras cerrar */}
      <Modal open={facturaOpen} title="Factura generada" onClose={() => setFacturaOpen(false)} size="lg"
        footer={<>
          <PrintFormatSelect />
          <Button variant="secondary" onClick={imprimirVenta}><i className="fa-solid fa-print" aria-hidden="true" /> Imprimir / PDF</Button>
          <Button variant="gold" onClick={() => setFacturaOpen(false)}>Cerrar</Button>
        </>}>
        {ultimaVenta ? <InvoiceTicket factura={ultimaVenta} empresa={empresa} cajero={cajeroLabel} /> : null}
      </Modal>

      {mesasQuery.isLoading && !preventa ? <Spinner className="h-5 w-5" /> : null}
    </div>
  );
}
