import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Preventa, PreventaCuenta, PreventaDetalle, Producto, Venta } from '../../lib/types';
import { formatMoney, toNumber } from '../../lib/format';
import { calcularSubtotal, calcularTotales, ivaTasaEmpresa, leerAplicarIva, parseCOP, roundCOP, TOLERANCIA_PAGO } from '../../lib/money';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Badge, Button, Modal, Select, Spinner, useToast } from '../components/ui';
import { InvoiceTicket } from '../components/InvoiceTicket';
import { PrintFormatSelect } from '../components/PrintFormatSelect';
import { printPrefactura } from '../../lib/prefactura';
import { printInvoice } from '../../lib/invoice';

const METODOS_PAGO = ['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'TRANSFERENCIA', 'TARJETA', 'BANCOLOMBIA'] as const;
const MAX_MESAS = 12;

interface EditItem {
  producto_id: number;
  codigo: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  stock?: number;
  /** Sub-cuenta de la mesa a la que pertenece la línea. */
  cuenta: number;
}

interface MesaRef {
  numero: number;
  nombre?: string | null;
}

const CUENTA_FALLBACK: PreventaCuenta = { id: 0, numero: 1, estado: 'ABIERTA' };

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
  /* IVA APAGADO POR DEFECTO: la mesa arranca sin IVA; se activa con un clic. */
  const [aplicarIva, setAplicarIva] = useState<boolean>(false);
  /* Sub-cuenta activa y alcance del cobro. */
  const [cuentaActiva, setCuentaActiva] = useState<number>(1);
  const [alcanceCierre, setAlcanceCierre] = useState<'cuenta' | 'mesa'>('cuenta');
  const [creandoCuenta, setCreandoCuenta] = useState(false);
  const [eliminandoCuenta, setEliminandoCuenta] = useState(false);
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
  /* Renombrar mesa. */
  const [mesaEditando, setMesaEditando] = useState<MesaRef | null>(null);
  const [nombreMesa, setNombreMesa] = useState('');
  const [guardandoMesa, setGuardandoMesa] = useState(false);
  /* Traslado de una cuenta a otra mesa. */
  const [trasladarOpen, setTrasladarOpen] = useState(false);
  const [mesaDestino, setMesaDestino] = useState<number | ''>('');
  const [trasladando, setTrasladando] = useState(false);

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
  const { total } = calcularTotales({ subtotal, ivaTasa, aplicarIva });
  const ivaTasaMostrada = aplicarIva ? ivaTasa : 0;

  const cuentas = useMemo<PreventaCuenta[]>(
    () => (preventa?.cuentas?.length ? preventa.cuentas : [CUENTA_FALLBACK]),
    [preventa]
  );
  const cuentaActivaObj = cuentas.find((c) => c.numero === cuentaActiva) || cuentas[0];
  const itemsCuenta = useMemo(
    () => items.filter((i) => i.cuenta === cuentaActiva),
    [items, cuentaActiva]
  );
  const subtotalCuenta = useMemo(
    () => calcularSubtotal(itemsCuenta.map((i) => ({ precio_unitario: i.precio_unitario, cantidad: i.cantidad }))),
    [itemsCuenta]
  );
  const { iva: ivaCuenta, total: totalCuenta } = calcularTotales({ subtotal: subtotalCuenta, ivaTasa, aplicarIva });
  const totalCobro = alcanceCierre === 'cuenta' ? totalCuenta : total;

  const sumaPagosMixtos = useMemo(
    () => roundCOP(pagosMixtos
      .filter((pago) => parseCOP(pago.monto) > 0)
      .reduce((acc, pago) => acc + parseCOP(pago.monto), 0)),
    [pagosMixtos]
  );
  const diferenciaPagosMixtos = roundCOP(sumaPagosMixtos - roundCOP(totalCobro));

  const cargarPreventa = (p: Preventa) => {
    setPreventa(p);
    setNotas(p.notas || '');
    /* Registro guardado con IVA sigue con IVA; si el campo no existe
       (registros viejos), arranca SIN IVA como el resto del sistema. */
    setAplicarIva(leerAplicarIva(p.aplicar_iva, false));
    const mapped: EditItem[] = (p.detalles || []).map((d: PreventaDetalle) => ({
      producto_id: Number(d.producto_id ?? 0),
      codigo: d.codigo,
      nombre_producto: d.nombre_producto,
      cantidad: Number(d.cantidad),
      precio_unitario: Number(d.precio_unitario),
      cuenta: Number(d.cuenta ?? 1)
    }));
    setItems(mapped);

    const lista = p.cuentas?.length ? p.cuentas : [CUENTA_FALLBACK];
    const abiertas = lista.filter((c) => c.estado === 'ABIERTA');
    /* Conserva la cuenta actual si sigue abierta; si no, la primera con productos. */
    const actual = lista.find((c) => c.numero === cuentaActiva && c.estado === 'ABIERTA');
    const conItems = abiertas.find((c) => mapped.some((i) => i.cuenta === c.numero));
    setCuentaActiva(actual?.numero ?? conItems?.numero ?? abiertas[0]?.numero ?? 1);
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
    if (cuentaActivaObj?.estado !== 'ABIERTA') {
      toast.warn('La cuenta está pagada. Selecciona o crea otra cuenta.');
      return;
    }
    const id = Number(p.id);
    setItems((prev) => {
      const existente = prev.find((i) => i.producto_id === id && i.cuenta === cuentaActiva);
      if (existente) {
        return prev.map((i) =>
          i.producto_id === id && i.cuenta === cuentaActiva ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      return [...prev, {
        producto_id: id,
        codigo: p.codigo || '',
        nombre_producto: p.nombre,
        cantidad: 1,
        precio_unitario: toNumber(p.precio),
        stock: toNumber(p.stock),
        cuenta: cuentaActiva
      }];
    });
  };

  const cambiarCantidad = (producto_id: number, cuenta: number, cantidad: number) =>
    setItems((prev) => prev.map((i) =>
      i.producto_id === producto_id && i.cuenta === cuenta
        ? { ...i, cantidad: Math.max(1, Math.trunc(cantidad || 1)) }
        : i
    ));
  const cambiarPrecio = (producto_id: number, cuenta: number, precio: number) =>
    setItems((prev) => prev.map((i) =>
      i.producto_id === producto_id && i.cuenta === cuenta
        ? { ...i, precio_unitario: Math.max(0, Math.round(precio || 0)) }
        : i
    ));
  const quitar = (producto_id: number, cuenta: number) =>
    setItems((prev) => prev.filter((i) => !(i.producto_id === producto_id && i.cuenta === cuenta)));

  /** Reasigna una línea a otra sub-cuenta; si ya existe el producto allí, suma cantidades. */
  const moverProducto = (producto_id: number, desde: number, hacia: number) => {
    if (hacia === desde) return;
    const destinoCuenta = cuentas.find((c) => c.numero === hacia);
    if (destinoCuenta?.estado !== 'ABIERTA') { toast.warn('La cuenta destino está pagada.'); return; }
    const origen = items.find((i) => i.producto_id === producto_id && i.cuenta === desde);
    if (!origen) return;
    /* Si la cuenta destino ya tiene el producto, solo se combina si el precio
       unitario es el mismo; si no, se bloquea para no alterar el total. */
    const enDestino = items.find((i) => i.producto_id === producto_id && i.cuenta === hacia);
    if (enDestino && Number(enDestino.precio_unitario) !== Number(origen.precio_unitario)) {
      toast.warn(`Cuenta ${hacia} ya tiene ${origen.nombre_producto} con otro precio.`);
      return;
    }
    setItems((prev) => {
      const origenPrev = prev.find((i) => i.producto_id === producto_id && i.cuenta === desde);
      if (!origenPrev) return prev;
      const existente = prev.find((i) => i.producto_id === producto_id && i.cuenta === hacia);
      if (existente) {
        return prev
          .filter((i) => !(i.producto_id === producto_id && i.cuenta === desde))
          .map((i) => i.producto_id === producto_id && i.cuenta === hacia
            ? { ...i, cantidad: i.cantidad + origenPrev.cantidad }
            : i);
      }
      return prev.map((i) =>
        i.producto_id === producto_id && i.cuenta === desde ? { ...i, cuenta: hacia } : i
      );
    });
  };

  const payloadItems = () => items.map((i) => ({
    producto_id: i.producto_id,
    cantidad: i.cantidad,
    precio_unitario: i.precio_unitario,
    cuenta: i.cuenta
  }));

  /* PREFACTURA de la cuenta activa: sin crear venta ni tocar stock. */
  const imprimirPrefactura = () => {
    if (!preventa) return;
    if (!itemsCuenta.length) { toast.warn('La cuenta activa no tiene productos.'); return; }
    const detalles = itemsCuenta.map((i) => ({
      id: i.producto_id,
      producto_id: i.producto_id,
      codigo: i.codigo,
      nombre_producto: i.nombre_producto,
      cantidad: i.cantidad,
      precio_unitario: i.precio_unitario,
      subtotal: i.precio_unitario * i.cantidad,
      cuenta: i.cuenta
    }));
    const ok = printPrefactura(
      {
        ...preventa,
        subtotal: subtotalCuenta,
        iva: ivaCuenta,
        total: totalCuenta,
        iva_tasa: aplicarIva ? ivaTasa : 0,
        aplicar_iva: aplicarIva ? 1 : 0,
        detalles
      },
      empresa,
      cajeroLabel,
      {
        items: itemsCuenta.map((i) => ({
          producto_id: i.producto_id,
          codigo: i.codigo,
          nombre_producto: i.nombre_producto,
          cantidad: i.cantidad,
          precio_unitario: i.precio_unitario
        })),
        metodo_pago: metodoPago,
        caja: 'Caja principal',
        empresa_id: preventa.empresa_id,
        cuenta: cuentaActiva
      },
      { cuenta: cuentaActiva }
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

  const crearCuenta = async () => {
    if (!preventa || !puedeCrear) return;
    setCreandoCuenta(true);
    try {
      /* Guarda primero los cambios locales para no perderlos al recargar. */
      await api.preventas.editar(preventa.id, { items: payloadItems(), notas, aplicar_iva: aplicarIva });
      const r = await api.preventas.crearCuenta(preventa.id);
      cargarPreventa(r.data);
      const nueva = [...(r.data.cuentas || [])]
        .filter((c) => c.estado === 'ABIERTA')
        .sort((a, b) => b.numero - a.numero)[0];
      if (nueva) setCuentaActiva(nueva.numero);
      invalidar();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo crear la cuenta'); }
    finally { setCreandoCuenta(false); }
  };

  const eliminarCuentaActual = async () => {
    if (!preventa || !puedeCrear) return;
    if (itemsCuenta.length) { toast.warn('Vacía la cuenta antes de eliminarla.'); return; }
    if (!window.confirm(`¿Eliminar la Cuenta ${cuentaActiva}?`)) return;
    setEliminandoCuenta(true);
    try {
      await api.preventas.editar(preventa.id, { items: payloadItems(), notas, aplicar_iva: aplicarIva });
      const r = await api.preventas.eliminarCuenta(preventa.id, cuentaActiva);
      cargarPreventa(r.data);
      invalidar();
      toast.ok('Cuenta eliminada');
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo eliminar la cuenta'); }
    finally { setEliminandoCuenta(false); }
  };

  const abrirRenombrar = (mesa: MesaRef) => {
    setMesaEditando(mesa);
    setNombreMesa(mesa.nombre || `Mesa ${mesa.numero}`);
  };

  const guardarNombreMesa = async () => {
    if (!mesaEditando) return;
    setGuardandoMesa(true);
    try {
      const r = await api.preventas.renombrarMesa(mesaEditando.numero, nombreMesa.trim());
      if (preventa && Number(preventa.mesa_numero) === mesaEditando.numero) {
        setPreventa((prev) => (prev ? { ...prev, mesa_nombre: r.data.nombre } : prev));
      }
      setMesaEditando(null);
      await queryClient.invalidateQueries({ queryKey: ['preventas', 'mesas'] });
      toast.ok('Mesa renombrada');
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo renombrar la mesa'); }
    finally { setGuardandoMesa(false); }
  };

  const trasladar = async () => {
    if (!preventa || mesaDestino === '') return;
    if (itemsCuenta.length === 0) { toast.warn('La cuenta activa no tiene productos.'); return; }
    setTrasladando(true);
    try {
      /* Guarda los cambios locales antes de mover la cuenta. */
      await api.preventas.editar(preventa.id, { items: payloadItems(), notas, aplicar_iva: aplicarIva });
      const r = await api.preventas.trasladarCuenta(preventa.id, cuentaActiva, Number(mesaDestino));
      toast.ok(`Cuenta trasladada a la mesa ${mesaDestino}`);
      setTrasladarOpen(false);
      setMesaDestino('');
      const restantes = r.data.detalles || [];
      if (restantes.length) {
        cargarPreventa(r.data);
        const siguiente = (r.data.cuentas || []).find(
          (c) => c.estado === 'ABIERTA' && restantes.some((d) => Number(d.cuenta) === c.numero)
        );
        if (siguiente) setCuentaActiva(siguiente.numero);
      } else {
        setPreventa(null);
        setItems([]);
        setNotas('');
      }
      await invalidar();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo trasladar la cuenta'); }
    finally { setTrasladando(false); }
  };

  const cerrar = async () => {
    if (!preventa) return;
    const cobrarCuenta = alcanceCierre === 'cuenta';

    if (cobrarCuenta && cuentaActivaObj?.estado !== 'ABIERTA') {
      toast.warn('La cuenta activa ya está pagada.');
      return;
    }
    if (cobrarCuenta && itemsCuenta.length === 0) {
      toast.warn('La cuenta activa no tiene productos.');
      return;
    }
    if (!cobrarCuenta && items.length === 0) {
      toast.warn('La mesa no tiene productos.');
      return;
    }

    setCerrando(true);
    try {
      /* Cobrar solo exige PREVENTA_CERRAR. Si no se puede editar, se cobra
         lo ya guardado en el servidor; con permiso de crear/editar se guarda
         primero lo que está en pantalla. */
      let guardada: { data: Preventa };
      if (puedeCrear) {
        guardada = await api.preventas.editar(preventa.id, { items: payloadItems(), notas, aplicar_iva: aplicarIva });
      } else {
        guardada = { data: await api.preventas.obtener(preventa.id) };
      }

      /* Total del alcance elegido, RECALCULADO por el servidor. */
      const detallesServer = guardada.data.detalles || [];
      const detallesCobro = cobrarCuenta
        ? detallesServer.filter((d) => Number(d.cuenta) === cuentaActiva)
        : detallesServer;
      if (!detallesCobro.length) { toast.warn('No hay productos para cobrar.'); return; }
      const subtotalServer = roundCOP(
        detallesCobro.reduce((acc, d) => acc + Number(d.subtotal || 0), 0)
      );
      const totalServer = calcularTotales({ subtotal: subtotalServer, ivaTasa, aplicarIva }).total;

      /* Pago mixto: la suma debe igualar el total del alcance (cuenta o mesa).
         SIN DECIMALES (COP entero); filas vacías / montos que redondean a 0 se
         ignoran; no se exige contar filas. */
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
          toast.warn(`La suma de los pagos debe ser igual al total. ${detalle}`);
          return; // `finally` apaga `cerrando`
        }
      }

      const body = {
        metodo_pago: usarPagosMixtos ? 'MIXTO' : metodoPago,
        pagos,
        caja: 'Caja principal',
        aplicar_iva: aplicarIva
      };
      const r = cobrarCuenta
        ? await api.preventas.cerrarCuenta(preventa.id, cuentaActiva, body)
        : await api.preventas.cerrar(preventa.id, body);

      toast.ok(`Venta realizada${r.venta?.numero_factura ? ` - ${r.venta.numero_factura}` : ''}`);
      /* Mostrar factura en pantalla + imprimible al cerrar. */
      setUltimaVenta({ ...(r.venta as Venta) });
      setFacturaOpen(true);
      setCerrarOpen(false);
      setUsarPagosMixtos(false);
      setPagosMixtos([{ metodo_pago: 'EFECTIVO', monto: '' }]);

      if (cobrarCuenta && (r.data?.detalles || []).length) {
        /* La mesa sigue abierta con las cuentas pendientes. */
        cargarPreventa(r.data);
        const restantes = r.data.detalles || [];
        const siguiente = (r.data.cuentas || []).find(
          (c) => c.estado === 'ABIERTA' && restantes.some((d) => Number(d.cuenta) === c.numero)
        );
        if (siguiente) setCuentaActiva(siguiente.numero);
      } else {
        setPreventa(null);
        setItems([]);
        setNotas('');
      }
      await invalidar();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo cerrar (revisa inconsistencias de stock/producto)'); }
    finally { setCerrando(false); }
  };

  const cancelar = async () => {
    if (!preventa) return;
    if (!window.confirm('¿Cancelar esta preventa? No afecta el inventario.')) return;
    try {
      await api.preventas.cancelar(preventa.id);
      setPreventa(null); setItems([]); setNotas(''); setCuentaActiva(1); invalidar();
      toast.ok('Preventa cancelada');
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

  const alcanceCuentaDisponible = cuentaActivaObj?.estado === 'ABIERTA' && itemsCuenta.length > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Facturas de preventa por mesa</h1>
          <p className="text-sm text-slate-400">Hasta {maxMesas} mesas - sub-cuentas por mesa - el stock se descuenta solo al cobrar.</p>
        </div>
        {preventa ? <Badge tone="gold">{preventa.numero_preventa}</Badge> : null}
      </div>

      {/* GRID DE MESAS */}
      {!preventa ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {mesas.map((m) => {
            const abierta = m.preventa_abierta;
            const cuentasAbiertas = Math.max(1, Number(abierta?.cuentas_abiertas ?? 1));
            return (
              <div
                key={m.id}
                className={`kaja-panel flex flex-col gap-2 p-4 transition-colors duration-200 ${
                  abierta
                    ? 'border-kaja-yellow/50 hover:border-kaja-yellow'
                    : 'hover:border-kaja-blue/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void abrirMesa(m.numero)}
                  disabled={!puedeCrear}
                  className="flex w-full flex-col gap-1 text-left disabled:opacity-60"
                >
                  <span className="text-base font-bold text-white">{m.nombre || `Mesa ${m.numero}`}</span>
                  <span className="text-[11px] text-slate-400">Mesa {m.numero}</span>
                  {abierta ? (
                    <Badge tone="gold">
                      Abierta - {cuentasAbiertas} {cuentasAbiertas === 1 ? 'cuenta' : 'cuentas'} - {formatMoney(abierta.total)}
                    </Badge>
                  ) : (
                    <span className="text-[11px] text-slate-500">Libre</span>
                  )}
                </button>
                {puedeCrear ? (
                  <button
                    type="button"
                    onClick={() => abrirRenombrar(m)}
                    className="self-start rounded border border-slate-600/70 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:border-kaja-blue/60 hover:text-white"
                  >
                    <i className="fa-solid fa-pen mr-1" aria-hidden="true" /> Renombrar
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          {/* AGREGAR PRODUCTOS */}
          <section className="kaja-panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                {preventa.mesa_nombre || `Mesa ${preventa.mesa_numero}`}
                {puedeCrear && preventa.mesa_numero != null ? (
                  <button
                    type="button"
                    onClick={() => abrirRenombrar({ numero: Number(preventa.mesa_numero), nombre: preventa.mesa_nombre })}
                    className="rounded border border-slate-600/60 px-1.5 py-1 text-[10px] text-slate-400 hover:text-white"
                    aria-label="Renombrar mesa"
                  >
                    <i className="fa-solid fa-pen" aria-hidden="true" />
                  </button>
                ) : null}
              </h2>
              <Button variant="secondary" size="sm" onClick={() => { setPreventa(null); setItems([]); }}>{"<-"} Mesas</Button>
            </div>

            {/* SUB-CUENTAS */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {cuentas.map((c) => {
                const cerrada = c.estado === 'CERRADA';
                const activa = c.numero === cuentaActiva;
                const subtotalTab = calcularSubtotal(
                  items.filter((i) => i.cuenta === c.numero).map((i) => ({ precio_unitario: i.precio_unitario, cantidad: i.cantidad }))
                );
                return (
                  <button
                    key={c.numero}
                    type="button"
                    disabled={cerrada}
                    onClick={() => setCuentaActiva(c.numero)}
                    className={`rounded border px-3 py-1 text-xs font-bold transition ${
                      activa
                        ? 'border-kaja-blue bg-kaja-blue/20 text-white'
                        : cerrada
                          ? 'border-slate-700 text-slate-500'
                          : 'border-slate-600 text-slate-300 hover:border-kaja-blue/60'
                    }`}
                  >
                    Cuenta {c.numero}
                    {cerrada ? ' - Pagada' : subtotalTab ? ` - ${formatMoney(subtotalTab)}` : ''}
                    {c.origen_mesa_numero ? ` - desde Mesa ${c.origen_mesa_numero}` : ''}
                  </button>
                );
              })}
              {puedeCrear ? (
                <button
                  type="button"
                  onClick={() => void crearCuenta()}
                  disabled={creandoCuenta}
                  className="rounded border border-dashed border-slate-600 px-3 py-1 text-xs font-bold text-slate-300 hover:border-kaja-blue/60 disabled:opacity-50"
                >
                  + Cuenta
                </button>
              ) : null}
              {puedeCrear && cuentaActivaObj?.estado === 'ABIERTA' && itemsCuenta.length === 0 && cuentas.length > 1 ? (
                <button
                  type="button"
                  onClick={() => void eliminarCuentaActual()}
                  disabled={eliminandoCuenta}
                  className="rounded border border-red-500/40 px-3 py-1 text-xs font-bold text-red-300 hover:border-red-400 disabled:opacity-50"
                >
                  Quitar cuenta
                </button>
              ) : null}
            </div>

            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar producto..."
              className="mb-3 h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white"
            />
            <div className="max-h-[45vh] space-y-1 overflow-y-auto">
              {productosFiltrados.map((p) => (
                <button key={p.id} type="button" onClick={() => agregarProducto(p)} disabled={!puedeCrear}
                  className="flex w-full items-center justify-between gap-2 rounded border border-slate-700/60 px-3 py-2 text-left text-sm hover:border-kaja-blue/60 disabled:opacity-60">
                  <span className="truncate">{p.nombre}</span>
                  <span className="text-xs text-slate-400">Stock {toNumber(p.stock)} - {formatMoney(p.precio)}</span>
                </button>
              ))}
            </div>
          </section>

          {/* EDITOR EDITABLE */}
          <section className="kaja-panel p-4">
            <h2 className="mb-3 text-base font-bold text-white">
              Detalle - Cuenta {cuentaActiva}
              {cuentaActivaObj?.estado === 'CERRADA' ? <span className="ml-2 text-xs text-emerald-300">Pagada</span> : null}
            </h2>
            {itemsCuenta.length === 0 ? (
              <p className="text-sm text-slate-500">
                {cuentaActivaObj?.estado === 'CERRADA' ? 'Esta cuenta ya fue cobrada.' : 'Sin productos. Agrega para armar la cuenta.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {itemsCuenta.map((i) => (
                  <li key={`${i.cuenta}-${i.producto_id}`} className="rounded border border-slate-700/60 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-white">{i.nombre_producto}</span>
                      <button type="button" onClick={() => quitar(i.producto_id, i.cuenta)} className="text-red-300 hover:text-red-200" aria-label="Quitar">✕</button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <button type="button" onClick={() => cambiarCantidad(i.producto_id, i.cuenta, i.cantidad - 1)} className="h-7 w-7 rounded border border-slate-600">-</button>
                      <input type="number" min={1} value={i.cantidad} onChange={(e) => cambiarCantidad(i.producto_id, i.cuenta, Number(e.target.value))}
                        className="h-7 w-16 rounded border border-slate-600 bg-slate-950 px-1 text-center text-white" />
                      <button type="button" onClick={() => cambiarCantidad(i.producto_id, i.cuenta, i.cantidad + 1)} className="h-7 w-7 rounded border border-slate-600">+</button>
                      <span className="ml-auto flex items-center gap-1 text-slate-400">
                        $<input type="number" min={0} step={1} value={i.precio_unitario} onChange={(e) => cambiarPrecio(i.producto_id, i.cuenta, Number(e.target.value))}
                          className="h-7 w-20 rounded border border-slate-600 bg-slate-950 px-1 text-right text-white" />
                      </span>
                      {cuentas.filter((c) => c.estado === 'ABIERTA').length > 1 && cuentaActivaObj?.estado === 'ABIERTA' ? (
                        <select
                          value={i.cuenta}
                          onChange={(e) => moverProducto(i.producto_id, i.cuenta, Number(e.target.value))}
                          className="h-7 rounded border border-slate-600 bg-slate-950 px-1 text-[11px] text-slate-300"
                          aria-label="Mover a cuenta"
                        >
                          {cuentas.filter((c) => c.estado === 'ABIERTA').map((c) => (
                            <option key={c.numero} value={c.numero}>Cuenta {c.numero}</option>
                          ))}
                        </select>
                      ) : null}
                    </div>
                    {i.stock != null && i.cantidad > i.stock ? (
                      <p className="mt-1 text-[11px] text-amber-300">⚠ cantidad &gt; stock disponible ({i.stock}); se revalida al cobrar.</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}

            <textarea value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Notas..." rows={2}
              className="mt-3 w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-sm text-white" />

            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between text-slate-300"><span>Subtotal cuenta</span><span>{formatMoney(subtotalCuenta)}</span></div>
              <div className="flex justify-between text-slate-300"><span>{aplicarIva ? `IVA (${ivaTasaMostrada}%)` : 'Sin IVA'}</span><span>{formatMoney(ivaCuenta)}</span></div>
              <div className="flex justify-between text-base font-bold text-white"><span>{aplicarIva ? `Total cuenta (${ivaTasaMostrada}%)` : 'Total cuenta sin IVA'}</span><span>{formatMoney(totalCuenta)}</span></div>
              {cuentas.length > 1 ? (
                <div className="flex justify-between text-xs text-slate-400"><span>Total mesa ({cuentas.length} cuentas)</span><span>{formatMoney(total)}</span></div>
              ) : null}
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
              <Button variant="secondary" disabled={itemsCuenta.length === 0} onClick={imprimirPrefactura}>
                <i className="fa-solid fa-print" aria-hidden="true" /> Imprimir prefactura (Cuenta {cuentaActiva})
              </Button>
              <Button
                variant="secondary"
                disabled={!puedeCrear || cuentaActivaObj?.estado !== 'ABIERTA' || itemsCuenta.length === 0}
                onClick={() => { setMesaDestino(''); setTrasladarOpen(true); }}
              >
                <i className="fa-solid fa-arrow-right-arrow-left" aria-hidden="true" /> Trasladar cuenta a otra mesa
              </Button>
              <Button
                variant="gold"
                disabled={!puedeCerrar || items.length === 0}
                onClick={() => { setAlcanceCierre(alcanceCuentaDisponible ? 'cuenta' : 'mesa'); setCerrarOpen(true); }}
              >
                Cobrar cuenta / mesa
              </Button>
              <Button variant="danger" disabled={!puedeCrear} onClick={() => void cancelar()}>Cancelar preventa</Button>
            </div>
          </section>
        </div>
      )}

      {/* RENOMBRAR MESA */}
      <Modal
        open={Boolean(mesaEditando)}
        title="Renombrar mesa"
        onClose={() => setMesaEditando(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setMesaEditando(null)}>Cancelar</Button>
            <Button variant="gold" loading={guardandoMesa} onClick={() => void guardarNombreMesa()}>Guardar</Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80" htmlFor="mesa-nombre">
            Nombre de la mesa
          </label>
          <input
            id="mesa-nombre"
            value={nombreMesa}
            maxLength={80}
            onChange={(e) => setNombreMesa(e.target.value)}
            className="h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white"
            placeholder={`Mesa ${mesaEditando?.numero ?? ''}`}
          />
          <p className="text-xs text-slate-400">Si lo dejas vacío se usará "Mesa {mesaEditando?.numero ?? ''}".</p>
        </div>
      </Modal>

      {/* TRASLADAR CUENTA */}
      <Modal
        open={trasladarOpen}
        title={`Trasladar Cuenta ${cuentaActiva}`}
        onClose={() => setTrasladarOpen(false)}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTrasladarOpen(false)}>Volver</Button>
            <Button variant="gold" loading={trasladando} disabled={mesaDestino === ''} onClick={() => void trasladar()}>
              Trasladar
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-slate-300">
            La cuenta y sus productos pasarán a otra mesa. <b>No se cobra ni se mueve stock</b>.
          </p>
          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80" htmlFor="mesa-destino">
            Mesa destino
          </label>
          <select
            id="mesa-destino"
            value={mesaDestino}
            onChange={(e) => setMesaDestino(e.target.value === '' ? '' : Number(e.target.value))}
            className="h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white"
          >
            <option value="">Selecciona una mesa...</option>
            {mesas
              .filter((m) => m.numero !== Number(preventa?.mesa_numero))
              .map((m) => (
                <option key={m.id} value={m.numero}>
                  {m.nombre || `Mesa ${m.numero}`}  -  {m.preventa_abierta ? `Abierta (${Math.max(1, Number(m.preventa_abierta.cuentas_abiertas ?? 1))} cuentas)` : 'Libre'}
                </option>
              ))}
          </select>
          <p className="text-xs text-slate-400">
            En la mesa destino se creará una cuenta nueva con los productos trasladados.
          </p>
        </div>
      </Modal>

      {/* CERRAR */}
      <Modal open={cerrarOpen} title="Cobrar cuenta / mesa" onClose={() => setCerrarOpen(false)} size="md"
        footer={<>
          <Button variant="secondary" onClick={() => setCerrarOpen(false)}>Volver</Button>
          <Button variant="gold" loading={cerrando} onClick={() => void cerrar()}>
            {alcanceCierre === 'cuenta' ? `Cobrar Cuenta ${cuentaActiva}` : 'Cobrar toda la mesa'}
          </Button>
        </>}>
        <div className="space-y-3 text-sm">
          <p className="text-slate-300">Al cobrar se crea la factura <b>EMITIDA</b> y se <b>descuenta el stock una sola vez</b>. Se revalida stock/producto; si hay inconsistencias se bloquea.</p>

          {/* ALCANCE DEL COBRO */}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={alcanceCierre === 'cuenta'}
              disabled={!alcanceCuentaDisponible}
              onClick={() => setAlcanceCierre('cuenta')}
              className={`rounded border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-40 ${
                alcanceCierre === 'cuenta'
                  ? 'border-kaja-blue bg-kaja-blue/20 text-white'
                  : 'border-slate-600 text-slate-300'
              }`}
            >
              Cuenta {cuentaActiva}
              <span className="mt-1 block font-mono text-sm">{formatMoney(totalCuenta)}</span>
            </button>
            <button
              type="button"
              aria-pressed={alcanceCierre === 'mesa'}
              onClick={() => setAlcanceCierre('mesa')}
              className={`rounded border px-3 py-2 text-left text-xs font-bold transition ${
                alcanceCierre === 'mesa'
                  ? 'border-kaja-blue bg-kaja-blue/20 text-white'
                  : 'border-slate-600 text-slate-300'
              }`}
            >
              Toda la mesa ({cuentas.length} cuentas)
              <span className="mt-1 block font-mono text-sm">{formatMoney(total)}</span>
            </button>
          </div>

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
                    Suma: {formatMoney(sumaPagosMixtos)} / {formatMoney(roundCOP(totalCobro))}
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
            <div className="flex justify-between">
              <span>{alcanceCierre === 'cuenta' ? `Cuenta ${cuentaActiva}` : 'Toda la mesa'} - {aplicarIva ? `con IVA (${ivaTasaMostrada}%)` : 'sin IVA'}</span>
              <b className="text-white">{formatMoney(totalCobro)}</b>
            </div>
            {usarPagosMixtos ? (
              <div className="mt-1 text-xs text-slate-400">
                {diferenciaPagosMixtos === 0
                  ? '✔️ Total de pagos mixtos coincide con el total.'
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
