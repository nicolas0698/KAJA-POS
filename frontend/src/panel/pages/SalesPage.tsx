import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Producto, Venta } from '../../lib/types';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  todayISO,
  toISODate,
  toNumber
} from '../../lib/format';
import {
  exportInvoiceCsv,
  exportSalesCsvFallback,
  invoiceNumber,
  printInvoice
} from '../../lib/invoice';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Badge, Button, Modal, Select, Spinner, useToast } from '../components/ui';
import { InvoiceTicket } from '../components/InvoiceTicket';
import { ArqueoModal } from '../components/ArqueoModal';
import type { Section } from '../layout/Shell';
import { encolarVenta, resumenColaHoy, suscribirCola, type VentaOffline } from '../../lib/offline/cola';
import { sincronizarCola } from '../../lib/offline/sync';
import { calcularSubtotal, calcularTotales, ivaTasaEmpresa, roundCOP, TOLERANCIA_PAGO } from '../../lib/money';

/* =========================================================================
   PUNTO DE VENTA — paridad con la sección `ventas` del panel legacy
   (legacy panel/js/main.js:2574-3348).

   Conserva:
   - Búsqueda/escáner de productos y grid de acceso rápido.
   - Carrito con control de stock, persistido en sessionStorage.
   - Subtotal, IVA 19 % y total con la misma fórmula del legacy.
   - Medios de pago y cálculo de cambio.
   - Factura electrónica con datos DIAN, CUFE e impresión / PDF.
   - Reporte diario y tabla de facturas con filtros, orden y paginación.
     Ambos muestran el día COMPLETO: sin corte por hora de cierre y con
     todas las páginas del servidor (nada de facturas "fantasma").
   - Ver, anular y eliminar con devolución de stock: SOLO administrador
     y desarrollador (el cajero solo vende y consulta).
   - Exportación de ventas y de una factura individual.
   ========================================================================= */

const CART_KEY = 'kajaVentaActual';
const INVOICE_KEY = 'kajaFacturaActual';
const JORNADA_KEY = 'kajaJornadaDesde';
const PAGE_FACTURAS = 10;

const METODOS_PAGO = ['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'TRANSFERENCIA', 'TARJETA', 'BANCOLOMBIA'] as const;

interface CartItem {
  id: number;
  nombre: string;
  precio: number;
  cantidad: number;
  codigo: string;
  stock: number;
}

function normalizar(texto: string | null | undefined): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function leerCarrito(): CartItem[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => ({
        id: Number(item?.id || 0),
        nombre: String(item?.nombre || ''),
        precio: Number(item?.precio || 0),
        cantidad: Number(item?.cantidad || 0),
        codigo: String(item?.codigo || ''),
        stock: Number(item?.stock ?? 999999)
      }))
      .filter((item) => item.id > 0 && item.cantidad > 0);
  } catch {
    return [];
  }
}

function leerFactura(): Partial<Venta> | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(INVOICE_KEY) || 'null');
    return raw && typeof raw === 'object' ? (raw as Partial<Venta>) : null;
  } catch {
    return null;
  }
}

function leerProductosInvitado(): Producto[] {
  try {
    const raw = JSON.parse(localStorage.getItem('kajaProductos') || '[]');
    return Array.isArray(raw) ? (raw as Producto[]) : [];
  } catch {
    return [];
  }
}

export function SalesPage({ onNavigate }: { onNavigate?: (section: Section) => void }) {
  const { empresa, role, user, isGuest, isPrivileged, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const puedeCrear = !isGuest && (isPrivileged || can('VENTA_CREAR'));
  const puedeVer = !isGuest && (isPrivileged || can('VENTA_VER'));
  /* ANULAR / ELIMINAR FACTURAS: EXCLUSIVO de ADMINISTRADOR y DESARROLLADOR.
     El CAJERO ya no recibe `VENTA_ANULAR` (migracion 0029) y el backend
     exige `soloAdministrador` en PATCH /:id/anular, DELETE /:id y /:id/purgar,
     asi que aqui solo se oculta la accion (el 403 del servidor manda). */
  const rolUpper = String(role || '').toUpperCase();
  const esAdminFacturas = !isGuest && (isDeveloper || rolUpper === 'ADMINISTRADOR');
  const puedeAnular = esAdminFacturas;
  /* P1.1: "eliminar" una factura es una accion administrativa y ya NO borra
     fisicamente: la pasa a estado ANULADA con el stock devuelto. */
  const puedeEliminar = esAdminFacturas;
  /* CIERRE DE CAJA:
     - CIERRE DIARIO (`POST /api/caja`): CAJERO + ADMINISTRADOR (+ desarrollador).
     - ARQUEO (`POST /api/caja/arqueo`): SOLO ADMINISTRADOR (+ desarrollador).
     - ELIMINAR cierres/arqueos: SOLO ADMINISTRADOR (+ desarrollador); no cajero.
     Backend lo exige (403). */
  const esAdminCierre = !isGuest && (isDeveloper || rolUpper === 'ADMINISTRADOR');
  /* Cajero puede hacer el cierre diario (no arqueo, no eliminar). */
  const puedeCerrarDiario = !isGuest && (esAdminCierre || rolUpper === 'CAJERO');

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  /* `hoy` recalculable: al cerrar caja se recomputa (listo para el nuevo día)
     y al recuperar foco/visibilidad, para no quedar pegado a un día viejo. */
  const [hoy, setHoy] = useState<string>(todayISO);
  const refrescarHoy = useCallback(() => setHoy(todayISO()), []);
  useEffect(() => {
    const onFocus = () => refrescarHoy();
    const onVisible = () => { if (document.visibilityState === 'visible') refrescarHoy(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refrescarHoy]);
  const productosQuery = useProducts(!isGuest);

  const productos = useMemo(() => {
    if (isGuest) return leerProductosInvitado();
    return productosQuery.data || [];
  }, [isGuest, productosQuery.data]);

  const productosDisponibles = useMemo(
    () => productos.filter((producto) => Number(producto.activo ?? 1) === 1),
    [productos]
  );

  const [busqueda, setBusqueda] = useState('');
  const [cart, setCart] = useState<CartItem[]>(leerCarrito);
  const [metodoPago, setMetodoPago] = useState<string>('EFECTIVO');
  /* IVA SELECCIONABLE: no se pone automaticamente; el cajero pulsa el boton. */
  /* IVA preactivado: la casilla arranca ACTIVADA; el cajero la desactiva con un clic. */
  const [aplicarIva, setAplicarIva] = useState<boolean>(true);
  const [usarPagosMixtos, setUsarPagosMixtos] = useState(false);
  const [pagosMixtos, setPagosMixtos] = useState<Array<{ metodo_pago: string; monto: string }>>([
    { metodo_pago: 'EFECTIVO', monto: '' }
  ]);
  const [recibido, setRecibido] = useState('');
  const [ultimaFactura, setUltimaFactura] = useState<Partial<Venta> | null>(leerFactura);
  const [facturaModal, setFacturaModal] = useState(false);
  const [devolucionItems, setDevolucionItems] = useState<Record<number, string>>({});
  const [devolucionMotivo, setDevolucionMotivo] = useState('');
  const [devolucionNota, setDevolucionNota] = useState('');
  const [devolucionBusy, setDevolucionBusy] = useState(false);
  const [creando, setCreando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [arqueoOpen, setArqueoOpen] = useState(false);
  const [cerrandoCaja, setCerrandoCaja] = useState(false);

  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  /* JORNADA: timestamp del último cierre; el reporte diario se acota a ventas
     POSTERIORES al cierre (sin borrar ventas; el cierre ya guardó su snapshot).
     Persistida en sessionStorage para sobrevivir al desmontar (pestaña Cierres). */
  const [jornadaDesde, setJornadaDesdeState] = useState<string | null>(() => {
    try { return sessionStorage.getItem(JORNADA_KEY); } catch { return null; }
  });
  const setJornadaDesde = useCallback((value: string | null) => {
    setJornadaDesdeState(value);
    try { if (value) sessionStorage.setItem(JORNADA_KEY, value); else sessionStorage.removeItem(JORNADA_KEY); } catch { /* noop */ }
  }, []);
  const [rango, setRango] = useState({ desde: hoy, hasta: hoy });
  /* false = el rango sigue al dia actual automaticamente (se re-sincroniza si
     la pestana cruza la medianoche o se deja abierta); true = el usuario
     elegio fechas a mano con "Buscar". Sin esto el Reporte de facturas seguia
     consultando un dia viejo y no mostraba las ventas nuevas. */
  const [rangoManual, setRangoManual] = useState(false);
  const [buscarFactura, setBuscarFactura] = useState('');
  const [estadoFactura, setEstadoFactura] = useState<'todas' | 'EMITIDA' | 'ANULADA'>('todas');
  const [sortFactura, setSortFactura] = useState<'fecha' | 'total'>('fecha');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageFacturas, setPageFacturas] = useState(1);

  /* Cola offline: refleja en la UI las ventas guardadas localmente que el
     servidor todavia no confirmo (o que quedaron en CONFLICTO). */
  const [colaHoy, setColaHoy] = useState<{
    pendientes: number;
    conflictos: number;
    total: number;
    ventas: VentaOffline[];
  }>({
    pendientes: 0,
    conflictos: 0,
    total: 0,
    ventas: []
  });
  const [sincronizando, setSincronizando] = useState(false);

  const refrescarCola = useCallback(async () => {
    const resumen = await resumenColaHoy(todayISO()).catch(() => null);
    if (resumen) setColaHoy(resumen);
  }, []);

  useEffect(() => {
    void refrescarCola();
    const off1 = suscribirCola(() => void refrescarCola());
    const onSync = (event: Event) => {
      const detalle = (event as CustomEvent<{ sincronizando?: boolean }>).detail;
      setSincronizando(Boolean(detalle?.sincronizando));
      void refrescarCola();
      /* Fin de un pase de sincronizacion: el servidor ya registro ventas que
         estaban en la cola, asi que stock y reportes deben refrescarse. */
      if (!detalle?.sincronizando) refrescarVentas();
    };
    window.addEventListener('kaja:sync-estado', onSync);
    return () => {
      off1();
      window.removeEventListener('kaja:sync-estado', onSync);
    };
  }, [refrescarCola]);

  const posRef = useRef<HTMLDivElement>(null);
  const buscadorRef = useRef<HTMLInputElement>(null);

  const cajeroLabel = usuarioLabel;

  /* -----------------------------------------------------------------------
     PERSISTENCIA
     ----------------------------------------------------------------------- */
  useEffect(() => {
    sessionStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  const guardarFactura = useCallback((factura: Partial<Venta> | null) => {
    setUltimaFactura(factura);
    if (factura) sessionStorage.setItem(INVOICE_KEY, JSON.stringify(factura));
    else sessionStorage.removeItem(INVOICE_KEY);
  }, []);

  /* CERRAR CAJA: vaciar lo que hay en pantalla + invalidar + listo para el
     nuevo día. NO borra ventas ni cierres en BD; el cierre queda guardado
     (pestaña Cierres de caja). */
  const reiniciarParaNuevoDia = useCallback(() => {
    // carrito
    setCart([]);
    try { sessionStorage.removeItem(CART_KEY); } catch { /* noop */ }
    // pago
    setMetodoPago('EFECTIVO');
    setUsarPagosMixtos(false);
    setPagosMixtos([{ metodo_pago: 'EFECTIVO', monto: '' }]);
    setRecibido('');
    setAplicarIva(true);
    // búsqueda / factura / devolución
    setBusqueda('');
    guardarFactura(null);
    setFacturaModal(false);
    setDevolucionItems({});
    setDevolucionMotivo('');
    setDevolucionNota('');
    // filtros del "Reporte de facturas": al DIA NUEVO (no al `hoy` anterior,
    // que era el valor capturado antes de refrescarlo).
    const nuevoHoy = todayISO();
    setRangoManual(false);
    setRango({ desde: nuevoHoy, hasta: nuevoHoy });
    setDesde(nuevoHoy);
    setHasta(nuevoHoy);
    setBuscarFactura('');
    setEstadoFactura('todas');
    setPageFacturas(1);
    // offline
    setColaHoy({ pendientes: 0, conflictos: 0, total: 0, ventas: [] });
    // nuevo día + JORNADA: solo queda como referencia ("ultimo cierre");
    // el reporte muestra el dia COMPLETO, sin cortes por hora.
    setArqueoOpen(false);
    refrescarHoy();
    setJornadaDesde(new Date().toISOString());
    // Refrescar datos SIN vaciar la cache: `removeQueries` sobre la lista de
    // facturas dejaba el reporte vacio hasta volver a entrar a la pantalla.
    queryClient.cancelQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    // refrescar el resto de datos que cuelgan de 'sales' y del dia
    queryClient.invalidateQueries({ queryKey: ['caja'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['resumen-dia'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
  }, [guardarFactura, queryClient, refrescarHoy, setJornadaDesde]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(document.fullscreenElement === posRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  /* Día siguiente: la jornada del cierre (mismo día local) se limpia. */
  useEffect(() => {
    if (jornadaDesde && toISODate(new Date(jornadaDesde)) !== hoy) setJornadaDesde(null);
  }, [hoy, jornadaDesde, setJornadaDesde]);

  /* Mientras el rango sea automatico, sigue al "hoy" (foco/visibilidad o
     medianoche) para no seguir listando un dia viejo. */
  useEffect(() => {
    if (rangoManual) return;
    setRango({ desde: hoy, hasta: hoy });
    setDesde(hoy);
    setHasta(hoy);
    setPageFacturas(1);
  }, [hoy, rangoManual]);

  /* -----------------------------------------------------------------------
     CONSULTAS
     ----------------------------------------------------------------------- */
  /* Trae TODAS las facturas de un rango: el backend techa a 500 por consulta
     y antes solo se pedia la pagina 1, asi que con mas de 500 facturas en el
     dia/rango las mas antiguas desaparecian del reporte SIN AVISO.
     Devuelve la misma forma que `api.ventas.listar` (data + meta.total). */
  const fetchVentasDelRango = async (desdeRango: string, hastaRango: string) => {
    const TAM = 500;
    const MAX_PAGINAS = 40; /* 20.000 facturas por rango: techo de seguridad. */
    const pedir = (pagina: number) =>
      api.ventas.listar({
        desde: desdeRango,
        hasta: hastaRango,
        page: pagina,
        pageSize: TAM,
        /* multitenant: filtrar por empresa; CAJERO usa su empresa (backend igual). */
        empresa_id: empresa?.id ?? undefined
      });
    const primera = await pedir(1);
    const total = Number(primera.meta?.total ?? primera.data?.length ?? 0);
    const filas = [...(primera.data || [])];
    const paginas = Math.min(Math.ceil(total / TAM), MAX_PAGINAS);
    for (let pagina = 2; pagina <= paginas && filas.length < total; pagina += 1) {
      const lote = (await pedir(pagina)).data || [];
      if (!lote.length) break;
      filas.push(...lote);
    }
    return { data: filas, meta: { total, page: 1, pageSize: TAM } };
  };

  const ventasHoyQuery = useQuery({
    /* DIA COMPLETO: ya NO se acota por hora de cierre (`desde_ts`); el corte
       de jornada dejaba fuera del reporte todo lo vendido antes de cerrar.
       El snapshot del cierre sigue guardado en la pestana Cierres. */
    queryKey: ['sales', 'daily', hoy, empresa?.id ?? null],
    queryFn: () => fetchVentasDelRango(hoy, hoy),
    enabled: puedeVer,
    staleTime: 10_000,
    retry: 1
  });

  /* P1.2: total del dia calculado EN EL SERVIDOR (solo facturas EMITIDA),
     asi el reporte deja de truncarse al sumar solo las primeras 100. */
  const resumenHoyQuery = useQuery({
    queryKey: ['sales', 'daily-resumen', hoy, empresa?.id ?? null],
    queryFn: () =>
      api.resumenDia(hoy, {
        empresa_id: empresa?.id ?? undefined
      }),
    enabled: puedeVer,
    staleTime: 10_000,
    retry: 1
  });

  const facturasQuery = useQuery({
    queryKey: ['sales', 'list', rango.desde, rango.hasta, empresa?.id ?? null],
    queryFn: () => fetchVentasDelRango(rango.desde, rango.hasta),
    enabled: puedeVer,
    staleTime: 10_000,
    retry: 1
  });

  const refrescarVentas = useCallback(() => {
    /* I2: garantizar que la lista de facturas (para anular) y el reporte diario
       se refresquen tras crear/anular; invalida todo lo que cuelga de ['sales']. */
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    /* Asegurar REPORTE DIARIO + REPORTE DE FACTURAS (cajero y admin/mesas). */
    queryClient.invalidateQueries({ queryKey: ['sales', 'daily'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'daily-resumen'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'list'] });
    return queryClient.refetchQueries({ queryKey: ['sales'], type: 'active' });
  }, [queryClient]);

  /* -----------------------------------------------------------------------
     PRODUCTOS Y CARRITO
     ----------------------------------------------------------------------- */
  const productosVisibles = useMemo(() => {
    const q = normalizar(busqueda);
    const lista = q
      ? productosDisponibles.filter(
          (producto) =>
            normalizar(producto.codigo).includes(q) || normalizar(producto.nombre).includes(q)
        )
      : productosDisponibles;
    return lista.slice(0, 48);
  }, [productosDisponibles, busqueda]);

  const agregarAlCarrito = useCallback(
    (producto: Producto) => {
      if (!puedeCrear) {
        toast.warn('Tu rol no tiene permiso para registrar ventas');
        return;
      }
      const id = Number(producto.id);
      const stock = toNumber(producto.stock);
      const existente = cart.find((item) => item.id === id);
      const enCarrito = existente ? existente.cantidad : 0;

      if (enCarrito + 1 > stock) {
        toast.error(`Stock insuficiente: ${producto.nombre} (disponible ${stock})`);
        return;
      }

      setCart((prev) => {
        const encontrado = prev.find((item) => item.id === id);
        if (encontrado) {
          return prev.map((item) =>
            item.id === id ? { ...item, cantidad: item.cantidad + 1 } : item
          );
        }
        return [
          ...prev,
          {
            id,
            nombre: producto.nombre,
            precio: toNumber(producto.precio),
            cantidad: 1,
            codigo: producto.codigo || '',
            stock
          }
        ];
      });
    },
    [cart, puedeCrear, toast]
  );

  const agregarPorBusqueda = () => {
    const q = normalizar(busqueda);
    if (!q) {
      toast.warn('Escribe un código o nombre para buscar');
      return;
    }

    const exacto = productosDisponibles.find((producto) => normalizar(producto.codigo) === q);
    const encontrado =
      exacto || productosDisponibles.find((producto) => normalizar(producto.nombre).includes(q));

    if (!encontrado) {
      toast.error(`Producto no encontrado: ${busqueda.trim()}`);
      return;
    }

    agregarAlCarrito(encontrado);
    setBusqueda('');
    buscadorRef.current?.focus();
  };

  const cambiarCantidad = (id: number, delta: number) => {
    const item = cart.find((entry) => entry.id === id);
    if (!item) return;

    const nueva = item.cantidad + delta;
    if (delta > 0 && nueva > item.stock) {
      toast.error(`Stock insuficiente: ${item.nombre} (disponible ${item.stock})`);
      return;
    }

    setCart((prev) =>
      prev
        .map((entry) => (entry.id === id ? { ...entry, cantidad: nueva } : entry))
        .filter((entry) => entry.cantidad > 0)
    );
  };

  /* Totales con el MISMO nucleo que el backend: total mostrado == total cobrado. */
  const ivaTasa = ivaTasaEmpresa(empresa);
  const subtotal = useMemo(
    () => calcularSubtotal(cart.map((item) => ({ precio_unitario: item.precio, cantidad: item.cantidad }))),
    [cart]
  );
  const { iva, total } = calcularTotales({ subtotal, ivaTasa, aplicarIva });
  const ivaTasaMostrada = aplicarIva ? ivaTasa : 0;
  const itemsCount = cart.reduce((suma, item) => suma + item.cantidad, 0);
  const recibidoNumero = Number(recibido || 0);

  const cambio = useMemo(() => {
    if (!recibidoNumero) return { texto: `Cambio: ${formatMoney(0)}`, tono: 'neutro' as const };
    const diferencia = recibidoNumero - total;
    if (diferencia >= 0) {
      return { texto: `Cambio: ${formatMoney(diferencia)}`, tono: 'ok' as const };
    }
    return { texto: `Falta: ${formatMoney(Math.abs(diferencia))}`, tono: 'falta' as const };
  }, [recibidoNumero, total]);

  const nuevaVenta = () => {
    setCart([]);
    setRecibido('');
    guardarFactura(null);
    buscadorRef.current?.focus();
  };

  const vaciarCaja = () => {
    setCart([]);
    setRecibido('');
  };

  /* -----------------------------------------------------------------------
     VENTA (con cola offline)
     1. Se intenta registrar en el servidor con un client_uuid generado aqui.
     2. Si la API no responde (internet caido / red completa caida), la venta
        se guarda en IndexedDB con ese MISMO client_uuid y se reenvia sola
        cuando vuelva la conexion. El backend la reconoce y NO duplica.
     ----------------------------------------------------------------------- */
  const generarVenta = async () => {
    if (!puedeCrear) {
      toast.warn('Tu rol no tiene permiso para registrar ventas');
      return;
    }
    if (!cart.length) {
      toast.warn('Primero agrega productos a la caja');
      return;
    }

    // SIN DECIMALES (COP entero); filas vacias se ignoran; no se exige contar filas.
    const pagos = usarPagosMixtos
      ? pagosMixtos
          .filter((pago) => roundCOP(Number(pago.monto)) > 0)
          .map((pago) => ({ metodo_pago: pago.metodo_pago, monto: roundCOP(Number(pago.monto)) }))
      : undefined;
    if (usarPagosMixtos) {
      const suma = roundCOP(pagos?.reduce((acc, pago) => acc + pago.monto, 0) || 0);
      const totalCmp = roundCOP(total);
      if (!pagos?.length || Math.abs(suma - totalCmp) > TOLERANCIA_PAGO) {
        toast.warn('La suma de los pagos debe ser igual al total de la venta.');
        return;
      }
    }

    const clientUuid =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `kv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const items = cart.map((item) => ({ producto_id: item.id, cantidad: item.cantidad }));

    setCreando(true);
    try {
      const respuesta = await api.ventas.crear(
        items,
        usarPagosMixtos ? 'MIXTO' : metodoPago,
        'Caja principal',
        pagos,
        clientUuid,
        aplicarIva
      );

      const factura: Partial<Venta> = {
        ...respuesta.data,
        fecha_creacion: respuesta.data.fecha_creacion || new Date().toISOString(),
        usuario_nombre: respuesta.data.usuario_nombre || cajeroLabel
      };

      setCart([]);
      setRecibido('');
      setPagosMixtos([{ metodo_pago: 'EFECTIVO', monto: '' }]);
      guardarFactura(factura);
      setFacturaModal(true);
      refrescarVentas();
      toast.ok(`Venta ${factura.numero_factura} registrada con éxito`);
    } catch (error) {
      /* Sin conexion (red caida, internet caido) O error transitorio del
         servidor (5xx): la venta NO se registro, asi que se encola en vez
         de perderla. Los 4xx (validacion/stock) si se muestran como error:
         ahi reintentar no tiene sentido y lo decide el cajero. */
      const esSinRegistrar =
        (error instanceof ApiError &&
          (error.status === 0 || error.status >= 500 || error.codigo === 'API_NO_DISPONIBLE')) ||
        (error instanceof TypeError && /fetch|network/i.test(error.message));

      if (esSinRegistrar) {
        /* SIN CONEXION: se encola en vez de perder la venta. */
        const ventaOffline: VentaOffline = {
          client_uuid: clientUuid,
          items: cart.map((item) => ({
            producto_id: item.id,
            cantidad: item.cantidad,
            nombre: item.nombre,
            precio: item.precio,
            precio_unitario: item.precio
          })),
          metodo_pago: usarPagosMixtos ? 'MIXTO' : metodoPago,
          pagos,
          caja: 'Caja principal',
          fecha_local: new Date().toISOString(),
          empresa_id: empresa?.id,
          usuario: usuarioLabel,
          subtotal,
          iva,
          total,
          /* IVA seleccionable + snapshot de precio: total local == total tras sync. */
          aplicar_iva: aplicarIva,
          iva_tasa: aplicarIva ? ivaTasa : 0,
          estado: 'PENDIENTE',
          intentos: 0
        };
        try {
          await encolarVenta(ventaOffline);
          const facturaOffline: Partial<Venta> = {
            numero_factura: `PEND-${clientUuid.slice(0, 8).toUpperCase()}`,
            fecha_creacion: ventaOffline.fecha_local,
            metodo_pago: ventaOffline.metodo_pago,
            caja: 'Caja principal',
            subtotal,
            iva,
            total,
            estado: 'PENDIENTE',
            usuario_nombre: cajeroLabel,
            detalles: cart.map((item) => ({
              producto_id: item.id,
              codigo: item.codigo,
              nombre_producto: item.nombre,
              cantidad: item.cantidad,
              precio_unitario: item.precio,
              subtotal: item.precio * item.cantidad
            }))
            /* estado PENDIENTE no existe en el tipo Venta del servidor: es un
               ticket local hasta que la cola lo confirme. */
          } as unknown as Partial<Venta>;
          setCart([]);
          setRecibido('');
          setPagosMixtos([{ metodo_pago: 'EFECTIVO', monto: '' }]);
          guardarFactura(facturaOffline);
          setFacturaModal(true);
          toast.warn(
            'La venta quedó guardada en este equipo y se enviará sola al recuperar la conexión'
          );
        } catch {
          toast.error('No hay conexión y el navegador no permitió guardar la venta. Reintenta.');
        }
      } else {
        toast.error(error instanceof Error ? error.message : 'No se pudo registrar la venta');
      }
    } finally {
      setCreando(false);
    }
  };

  const verFactura = async (id: number) => {
    try {
      const factura = await api.ventas.obtener(id);
      guardarFactura(factura);
      setFacturaModal(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar la venta');
    }
  };

  const anularFactura = async (id: number) => {
    if (!puedeAnular) {
      toast.warn('Solo un administrador puede anular facturas');
      return;
    }
    if (
      !window.confirm(
        '¿Anular esta factura? Quedará registrada como ANULADA y el stock vuelve al inventario.'
      )
    ) {
      return;
    }

    try {
      const respuesta = await api.ventas.anular(id);
      await refrescarVentas();
      if (ultimaFactura?.id === id) guardarFactura(respuesta.data);
      toast.ok('Factura anulada y stock devuelto');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo anular la factura');
    }
  };

  const eliminarFactura = async (id: number) => {
    if (!puedeEliminar) {
      toast.warn('Tu rol no tiene permiso para eliminar facturas');
      return;
    }
    if (
      !window.confirm(
        '¿ANULAR ESTA FACTURA?\n\nLa factura quedará en estado ANULADA (auditable) y el stock volverá al inventario.'
      )
    ) {
      return;
    }

    try {
      const respuesta = await api.ventas.eliminar(id);
      refrescarVentas();
      if (ultimaFactura?.id === id) {
        guardarFactura(null);
        setFacturaModal(false);
      }
      toast.ok(respuesta.mensaje || 'Factura anulada');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la factura');
    }
  };

  /* PURGAR FACTURA ANULADA (borrado fisico irreversible, solo admin).
     La factura debe estar en estado ANULADA; una sola confirmacion, sin
     reescribir el numero. */
  const purgarFactura = async (id: number, numeroFactura?: string) => {
    if (!puedeEliminar) {
      toast.warn('Tu rol no tiene permiso para borrar facturas definitivamente');
      return;
    }
    const numero = numeroFactura || `#${id}`;
    if (
      !window.confirm(
        `¿Borrar definitivamente la factura ANULADA ${numero}?\n\nEsta acción NO se puede deshacer.`
      )
    ) {
      return;
    }
    try {
      const respuesta = await api.ventas.purgar(id);
      refrescarVentas();
      if (ultimaFactura?.id === id) {
        guardarFactura(null);
        setFacturaModal(false);
      }
      toast.ok(respuesta.mensaje || 'Factura borrada definitivamente');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo borrar la factura');
    }
  };

  /* -----------------------------------------------------------------------
     EXPORTACIÓN E IMPRESIÓN
     ----------------------------------------------------------------------- */
  const exportarVentas = async () => {
    setExportando(true);
    try {
      await api.exportaciones.ventas({ desde: rango.desde, hasta: rango.hasta });
      toast.ok('Ventas exportadas exitosamente a Excel');
    } catch {
      try {
        const respaldo = await fetchVentasDelRango(rango.desde, rango.hasta);
        if (exportSalesCsvFallback(respaldo.data || [])) {
          toast.ok('Archivo de ventas exportado correctamente');
        } else {
          toast.warn('No hay ventas para exportar en el rango seleccionado');
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Error al exportar ventas');
      }
    } finally {
      setExportando(false);
    }
  };

  const imprimirFactura = (factura: Partial<Venta>) => {
    if (!printInvoice(factura, empresa, cajeroLabel)) {
      toast.warn(
        'El navegador bloqueó la ventana de impresión. Habilita las ventanas emergentes.'
      );
    }
  };

  const exportarFacturaIndividual = (factura: Partial<Venta>) => {
    exportInvoiceCsv(factura);
    toast.ok('Factura exportada a Excel');
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === posRef.current) {
        await document.exitFullscreen();
      } else if (posRef.current?.requestFullscreen) {
        await posRef.current.requestFullscreen();
      } else {
        toast.warn('Pantalla completa no disponible en este navegador');
      }
    } catch {
      toast.error('No se pudo activar pantalla completa');
    }
  };

  /* -----------------------------------------------------------------------
     REPORTES
     ----------------------------------------------------------------------- */
  const ventasHoy = ventasHoyQuery.data?.data || [];
  /* P1.2: el total y el conteo vienen del servidor; el listado se usa solo
     para mostrar las ultimas facturas del dia.
     OFFLINE: se suman las ventas todavia encoladas para que el reporte local
     no muestre menos ventas de las que la caja realmente hizo. */
  const resumenHoy = resumenHoyQuery.data;
  /* Solo EMITIDA suma; ANULADA es informativa. No mezclar con `facturas`. */
  const ventasHoyEmitidas = ventasHoy.filter((v) => v.estado === 'EMITIDA');
  const totalHoy =
    (resumenHoy?.total ??
      ventasHoyEmitidas.reduce((suma, venta) => suma + toNumber(venta.total), 0)) +
    colaHoy.total;
  const facturasHoyCount = (resumenHoy?.count ?? ventasHoyEmitidas.length) + colaHoy.pendientes;
  /* Ventas de hoy aun encoladas, mostradas primero en la lista del reporte. */
  const colaHoyVentas = colaHoy.ventas;

  const facturas = useMemo(() => {
    let rows = facturasQuery.data?.data || [];
    const q = normalizar(buscarFactura);
    if (q) rows = rows.filter((venta) => normalizar(venta.numero_factura).includes(q));
    if (estadoFactura !== 'todas') rows = rows.filter((venta) => venta.estado === estadoFactura);

    const copia = [...rows];
    copia.sort((a, b) => {
      if (sortFactura === 'total') {
        const diferencia = toNumber(a.total) - toNumber(b.total);
        return sortDir === 'asc' ? diferencia : -diferencia;
      }
      const fa = new Date(a.fecha_creacion || 0).getTime();
      const fb = new Date(b.fecha_creacion || 0).getTime();
      return sortDir === 'asc' ? fa - fb : fb - fa;
    });
    return copia;
  }, [facturasQuery.data, buscarFactura, estadoFactura, sortFactura, sortDir]);

  /* Conteo separado del `Reporte de facturas` (no mezclar con `facturasHoyCount`),
     sobre el conjunto sin filtro de `estadoFactura`. */
  const facturasTodas = facturasQuery.data?.data || [];
  const facturasEmitidas = facturasTodas.filter((f) => f.estado === 'EMITIDA').length;
  const facturasAnuladas = facturasTodas.filter((f) => f.estado === 'ANULADA').length;
  /* Seguridad: si el servidor tiene MAS facturas de las que llegaron al
     navegador (tope de paginas), se avisa en vez de mostrar un total a medias. */
  const facturasServidor = Number(facturasQuery.data?.meta?.total || 0);
  const facturasPendientes = Math.max(0, facturasServidor - facturasTodas.length);

  const pageCount = Math.max(1, Math.ceil(facturas.length / PAGE_FACTURAS));
  const currentPage = Math.min(pageFacturas, pageCount);
  const facturasVisibles = facturas.slice(
    (currentPage - 1) * PAGE_FACTURAS,
    currentPage * PAGE_FACTURAS
  );

  useEffect(() => {
    if (pageFacturas > pageCount) setPageFacturas(pageCount);
  }, [pageFacturas, pageCount]);

  const aplicarFiltro = () => {
    if (desde && hasta && desde > hasta) {
      toast.warn('La fecha inicial no puede ser mayor que la final');
      return;
    }
    setRango({ desde, hasta });
    /* Rango elegido a mano: deja de seguir al dia automatico (si eligieron
       hoy, sigue al dia actual igual que antes). */
    setRangoManual(!(desde === hoy && hasta === hoy));
    setPageFacturas(1);
  };

  const cambiarOrden = (campo: 'fecha' | 'total') => {
    if (sortFactura === campo) {
      setSortDir((actual) => (actual === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortFactura(campo);
      setSortDir('desc');
    }
  };

  const empresaLabel = empresa?.nombre || 'Empresa activa';

  return (
    <div className="space-y-5">
      {/* CABECERA */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            {rolLabel} · {usuarioLabel}
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-white">Punto de venta</h1>
          <p className="text-sm text-slate-400">
            Venta rápida con facturación y reportes por caja · {empresaLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void toggleFullscreen()}>
            <i
              className={fullscreen ? 'fa-solid fa-compress' : 'fa-solid fa-expand'}
              aria-hidden="true"
            />
            {fullscreen ? 'Salir pantalla completa' : 'Pantalla completa'}
          </Button>
          <Button variant="gold" size="sm" onClick={nuevaVenta}>
            + Nueva venta
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={exportando}
            disabled={!puedeVer}
            onClick={() => void exportarVentas()}
          >
            <i className="fa-solid fa-file-excel text-emerald-300" aria-hidden="true" /> Exportar
            Excel
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              if (ultimaFactura) imprimirFactura(ultimaFactura);
              else toast.warn('Primero selecciona o genera una factura para imprimir/exportar en PDF');
            }}
          >
            <i className="fa-solid fa-file-pdf text-red-300" aria-hidden="true" /> Imprimir / PDF
          </Button>
        </div>
      </div>

      {isGuest ? (
        <div className="rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 px-4 py-3 text-sm text-amber-100">
          <i className="fa-solid fa-eye mr-2" aria-hidden="true" />
          Estás en modo invitado. La caja está en solo lectura y no se pueden registrar ventas.
        </div>
      ) : null}

      {!puedeVer ? (
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <i className="fa-solid fa-lock mr-2" aria-hidden="true" />
          Tu rol no tiene permiso <b>VENTA_VER</b> para consultar las facturas.
        </div>
      ) : null}

      {/* ESTADO DE CONEXION Y COLA OFFLINE */}
      {colaHoy.pendientes > 0 || colaHoy.conflictos > 0 || sincronizando ? (
        <div
          className={`rounded-kaja border px-4 py-3 text-sm ${
            colaHoy.conflictos > 0
              ? 'border-red-400/40 bg-red-950/40 text-red-200'
              : 'border-amber-400/40 bg-amber-950/40 text-amber-100'
          }`}
          role="status"
        >
          <i
            className={`fa-solid ${sincronizando ? 'fa-rotate fa-spin' : 'fa-cloud-arrow-up'} mr-2`}
            aria-hidden="true"
          />
          {sincronizando ? 'Sincronizando ventas pendientes…' : null}
          {!sincronizando && colaHoy.pendientes > 0 ? (
            <>
              {colaHoy.pendientes} venta(s) guardadas sin conexion (
              {formatMoney(colaHoy.total)}): se enviarán solas al recuperar internet.
            </>
          ) : null}
          {!sincronizando && colaHoy.pendientes === 0 && colaHoy.conflictos > 0 ? (
            <>{colaHoy.conflictos} venta(s) rechazadas por el servidor: revisa el detalle.</>
          ) : null}
          <button
            type="button"
            className="ml-2 underline underline-offset-2 hover:text-white"
            onClick={() => void sincronizarCola()}
          >
            Reintentar ahora
          </button>
        </div>
      ) : null}

      {/* ÁREA PRINCIPAL DEL POS */}
      <div
        ref={posRef}
        className={
          fullscreen
            ? 'grid min-h-screen gap-4 overflow-auto bg-kaja-bg p-4 lg:grid-cols-[1.15fr_0.85fr]'
            : 'grid gap-4 lg:grid-cols-[1.15fr_0.85fr]'
        }
      >
        {/* BUSCADOR Y GRID DE PRODUCTOS */}
        <section className="kaja-panel flex min-h-[420px] flex-col p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Buscar producto</h2>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Escáner / clic
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={buscadorRef}
              type="text"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  agregarPorBusqueda();
                }
              }}
              placeholder="Código o nombre del producto"
              aria-label="Código o nombre del producto"
              autoComplete="off"
              spellCheck={false}
              disabled={!puedeCrear}
              className="h-11 min-w-[200px] flex-1 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25 disabled:opacity-60"
            />
            <Button onClick={agregarPorBusqueda} disabled={!puedeCrear}>
              Agregar
            </Button>
          </div>

          <div className="mt-3 flex-1 overflow-y-auto pr-1" style={{ maxHeight: '54vh' }}>
            {productosQuery.isLoading && !isGuest ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
                <Spinner className="h-4 w-4 text-kaja-blue" /> Cargando inventario...
              </div>
            ) : productosQuery.isError && !isGuest ? (
              <div className="rounded-kaja border border-red-400/40 bg-red-950/30 px-3 py-6 text-center text-sm text-red-200">
                {productosQuery.error instanceof Error
                  ? productosQuery.error.message
                  : 'No se pudo cargar el inventario'}
              </div>
            ) : productosVisibles.length === 0 ? (
              <div className="rounded-kaja border border-dashed border-slate-700/80 px-4 py-8 text-center text-sm text-slate-400">
                {busqueda.trim()
                  ? 'No hay productos que coincidan con la búsqueda.'
                  : 'No hay productos activos en el inventario. Recarga o agrega productos.'}
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {productosVisibles.map((producto) => {
                  const stock = toNumber(producto.stock);
                  const sinStock = stock <= 0;
                  return (
                    <button
                      key={producto.id}
                      type="button"
                      onClick={() => agregarAlCarrito(producto)}
                      disabled={!puedeCrear || sinStock}
                      className="group flex min-h-[74px] flex-col justify-between rounded-kaja border border-slate-700/70 bg-slate-950/60 p-3 text-left transition hover:-translate-y-px hover:border-kaja-blue/60 hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kaja-yellow/70 disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <span className="line-clamp-2 text-[13px] font-semibold text-slate-100">
                        {producto.nombre}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
                        <span>
                          {producto.codigo || 'Sin código'} · Stock {formatNumber(stock)}
                        </span>
                        <span className="font-mono text-sm sm:text-base font-black text-kaja-yellow">
                          {formatMoney(producto.precio)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <p className="mt-2 text-[11px] text-slate-500">
            {formatNumber(productosDisponibles.length)} productos activos · clic o Enter para
            agregar a la caja.
          </p>
        </section>

        {/* CAJA */}
        <section className="kaja-panel flex min-h-[420px] flex-col p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Caja</h2>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Venta en curso
            </span>
          </div>

          {/* PANTALLA CLIENTE / TOTAL A PAGAR EN FORMATO GIGANTE */}
          <div className="relative overflow-hidden rounded-2xl border-2 border-kaja-yellow/60 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-5 text-center shadow-[0_8px_32px_rgba(250,204,21,0.22)]">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-kaja-blue via-kaja-yellow to-emerald-400" />
            <div className="flex items-center justify-between text-xs font-black uppercase tracking-[0.2em] text-kaja-yellow mb-1">
              <span className="flex items-center gap-1.5">
                <i className="fa-solid fa-desktop text-kaja-blue text-xs" aria-hidden="true" />
                <span>PANTALLA CLIENTE</span>
              </span>
              <span className="rounded-full bg-kaja-yellow/20 border border-kaja-yellow/40 px-2 py-0.5 text-[10px] text-kaja-yellow font-extrabold">
                TOTAL A PAGAR
              </span>
            </div>

            {/* NÚMERO GIGANTE VISIBLE PARA EL CLIENTE Y EL CAJERO */}
            <div className="my-2 font-mono text-5xl sm:text-6xl font-black tracking-tight text-white drop-shadow-[0_4px_22px_rgba(250,204,21,0.4)]">
              {formatMoney(total)}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 border-t border-slate-800/80 pt-2.5 text-xs sm:text-sm text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-bold text-white">
                <i className="fa-solid fa-cart-shopping text-kaja-blue text-xs" aria-hidden="true" />
                <span>{itemsCount} {itemsCount === 1 ? 'artículo' : 'artículos'}</span>
              </span>
              <span>
                Subtotal: <strong className="text-white font-mono font-bold">{formatMoney(subtotal)}</strong>
              </span>
              <span>
                {aplicarIva ? `IVA (${ivaTasaMostrada}%)` : 'Sin IVA'}: <strong className="text-emerald-400 font-mono font-bold">{formatMoney(iva)}</strong>
              </span>
            </div>
          </div>

          {/* BOTON IVA SELECCIONABLE: no se pone automaticamente */}
          <div className="mt-3">
            <button
              type="button"
              aria-pressed={aplicarIva}
              disabled={!puedeCrear}
              onClick={() => setAplicarIva((v) => !v)}
              className={`flex w-full items-center justify-between gap-2 rounded-kaja border px-3 py-2 text-xs font-bold uppercase tracking-wide transition disabled:opacity-60 ${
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
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Select
              label="Medio de pago"
              value={metodoPago}
              onChange={(event) => setMetodoPago(event.target.value)}
              disabled={!puedeCrear}
            >
              {METODOS_PAGO.map((metodo) => (
                <option key={metodo} value={metodo}>
                  {metodo}
                </option>
              ))}
            </Select>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Valor recibido
              </span>
              <input
                type="number"
                min={0}
                step={100}
                inputMode="numeric"
                value={recibido}
                onChange={(event) => setRecibido(event.target.value)}
                placeholder="$0"
                disabled={!puedeCrear}
                className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-lg font-mono font-bold text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25 disabled:opacity-60"
              />
            </label>
          </div>

          <div className="mt-3 rounded-kaja border border-slate-700/60 bg-slate-950/40 p-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={usarPagosMixtos}
                onChange={(event) => setUsarPagosMixtos(event.target.checked)}
                disabled={!puedeCrear}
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
                      className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-xs text-white"
                    >
                      {METODOS_PAGO.map((metodo) => <option key={metodo} value={metodo}>{metodo}</option>)}
                    </select>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={pago.monto}
                      onChange={(event) =>
                        setPagosMixtos((prev) =>
                          prev.map((item, i) => i === indice ? { ...item, monto: event.target.value } : item)
                        )
                      }
                      placeholder="Monto"
                      className="h-9 min-w-0 flex-1 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-right text-sm font-mono text-white"
                    />
                    {pagosMixtos.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setPagosMixtos((prev) => prev.filter((_, i) => i !== indice))}
                        className="rounded-kaja px-2 text-slate-400 hover:text-red-300"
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
                    onClick={() => setPagosMixtos((prev) => [...prev, { metodo_pago: 'NEQUI', monto: '' }])}
                    className="text-[11px] font-semibold text-kaja-blue hover:underline"
                  >
                    + Agregar medio
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Suma: {formatMoney(pagosMixtos.filter((pago) => roundCOP(Number(pago.monto || 0)) > 0).map((pago) => roundCOP(Number(pago.monto || 0))).reduce((acc, n) => acc + n, 0))} / {formatMoney(roundCOP(total))}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* VUELTO / CAMBIO EN FORMATO GIGANTE CUANDO SE INGRESA EFECTIVO */}
          {recibidoNumero > 0 ? (
            <div
              className={`mt-2.5 rounded-xl border-2 p-3 text-center transition-all ${
                cambio.tono === 'ok'
                  ? 'border-emerald-500/70 bg-emerald-950/60 shadow-[0_0_24px_rgba(16,185,129,0.2)]'
                  : 'border-amber-500/70 bg-amber-950/60 shadow-[0_0_24px_rgba(245,158,11,0.2)]'
              }`}
            >
              <span
                className={`text-[11px] font-black uppercase tracking-wider block ${
                  cambio.tono === 'ok' ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {cambio.tono === 'ok' ? 'Vuelto / Cambio a entregar' : 'Dinero faltante'}
              </span>
              <div
                className={`mt-0.5 font-mono text-3xl sm:text-4xl font-black ${
                  cambio.tono === 'ok' ? 'text-emerald-400 drop-shadow-[0_2px_12px_rgba(16,185,129,0.4)]' : 'text-amber-400'
                }`}
              >
                {cambio.texto}
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex-1 overflow-y-auto" style={{ maxHeight: '30vh' }}>
            {cart.length === 0 ? (
              <div className="rounded-kaja border border-dashed border-slate-700/80 px-4 py-8 text-center text-sm text-slate-500">
                No hay productos en la caja.
              </div>
            ) : (
              <ul className="space-y-2">
                {cart.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-kaja border border-slate-700/70 bg-slate-950/50 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-bold text-white">
                        {item.nombre}
                      </strong>
                      <div className="text-xs text-slate-300 font-mono mt-0.5 flex items-baseline gap-2">
                        <span className="text-slate-400">{item.cantidad} × {formatMoney(item.precio)}</span>
                        <span className="text-slate-500">=</span>
                        <b className="text-kaja-yellow font-black text-sm sm:text-base">{formatMoney(item.precio * item.cantidad)}</b>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => cambiarCantidad(item.id, -1)}
                        disabled={!puedeCrear}
                        aria-label={`Quitar una unidad de ${item.nombre}`}
                        className="grid h-8 w-8 place-items-center rounded-full border border-slate-600/70 bg-slate-900 text-sm font-bold text-slate-100 hover:border-kaja-blue/60 disabled:opacity-50"
                      >
                        -
                      </button>
                      <span className="min-w-[24px] text-center text-sm font-bold text-white">
                        {item.cantidad}
                      </span>
                      <button
                        type="button"
                        onClick={() => cambiarCantidad(item.id, 1)}
                        disabled={!puedeCrear}
                        aria-label={`Agregar una unidad de ${item.nombre}`}
                        className="grid h-8 w-8 place-items-center rounded-full border border-slate-600/70 bg-slate-900 text-sm font-bold text-slate-100 hover:border-kaja-blue/60 disabled:opacity-50"
                      >
                        +
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-3 grid gap-2">
            <Button fullWidth loading={creando} disabled={!puedeCrear} onClick={() => void generarVenta()}>
              Generar factura
            </Button>
            <Button
              fullWidth
              variant="secondary"
              disabled={!puedeCrear}
              onClick={vaciarCaja}
            >
              Vaciar caja
            </Button>
          </div>
        </section>
      </div>

      {/* FACTURA EN PANTALLA + REPORTE DIARIO */}
      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="kaja-panel p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Factura en pantalla</h2>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Corriente
            </span>
          </div>
          {ultimaFactura ? (
            <InvoiceTicket factura={ultimaFactura} empresa={empresa} cajero={cajeroLabel} />
          ) : (
            <div className="rounded-kaja border border-dashed border-slate-700/80 px-4 py-10 text-center text-sm text-slate-500">
              La factura aparecerá aquí cuando generes la venta.
            </div>
          )}
        </section>

        <section className="kaja-panel p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">
              Reporte diario{' '}
              <span className="text-[11px] font-semibold text-slate-500">({hoy})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {/* Informativo: el corte de cierre ya NO recorta el reporte
                  (se muestra el dia completo); el snapshot sigue en Cierres. */}
              {jornadaDesde ? (
                <span
                  className="rounded border border-slate-600/70 bg-slate-950/60 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400"
                  title="Último cierre de caja. El reporte muestra el día completo, sin cortes por hora."
                >
                  Último cierre:{' '}
                  {new Date(jornadaDesde).toLocaleTimeString('es-CO', {
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </span>
              ) : null}
              {/* ARQUEO: solo admin. CIERRE DIARIO: cajero + admin. */}
              {esAdminCierre ? (
                <Button
                  size="sm"
                  variant="gold"
                  disabled={!puedeVer}
                  onClick={() => {
                    if (colaHoy.pendientes > 0) {
                      toast.warn(
                        `Tienes ${colaHoy.pendientes} venta(s) sin sincronizar. Espera a que se envíen antes del arqueo.`
                      );
                      return;
                    }
                    setArqueoOpen(true);
                  }}
                >
                  <i className="fa-solid fa-cash-register text-kaja-bg" aria-hidden="true" /> Arqueo del día
                </Button>
              ) : null}
              {puedeCerrarDiario ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={cerrandoCaja}
                  disabled={cerrandoCaja || !puedeVer}
                  onClick={async () => {
                    if (colaHoy.pendientes > 0) {
                      toast.warn(`Tienes ${colaHoy.pendientes} venta(s) sin sincronizar. Espera antes del cierre diario.`);
                      return;
                    }
                    setCerrandoCaja(true);
                    try {
                      const r = await api.caja.cierre();
                      toast.ok(r.mensaje || 'Cierre diario registrado');
                      reiniciarParaNuevoDia();          /* vaciar pantalla + nuevo día */
                      onNavigate?.('cierres-caja');     /* queda en la pestaña de cierres */
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'No se pudo registrar el cierre diario');
                    } finally {
                      setCerrandoCaja(false);
                    }
                  }}
                >
                  <i className="fa-solid fa-lock" aria-hidden="true" /> Cierre diario
                </Button>
              ) : null}
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hoy</span>
            </div>
          </div>

          {!puedeVer ? (
            <p className="text-sm text-slate-500">Sin permiso para consultar ventas.</p>
          ) : ventasHoyQuery.isLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
              <Spinner className="h-4 w-4 text-kaja-blue" /> Cargando reporte...
            </div>
          ) : ventasHoyQuery.isError && colaHoy.pendientes === 0 ? (
            <p className="py-4 text-sm text-red-300">
              {ventasHoyQuery.error instanceof Error
                ? ventasHoyQuery.error.message
                : 'No se pudo cargar el reporte diario'}
            </p>
          ) : ventasHoy.length === 0 && colaHoy.ventas.length === 0 && !resumenHoyQuery.isLoading ? (
            <p className="py-6 text-center text-sm text-slate-500">Aún no hay ventas del día.</p>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-kaja border border-slate-700/70 bg-slate-950/50 px-3 py-2">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Facturas
                  </span>
                  <strong className="text-lg text-white">{formatNumber(facturasHoyCount)}</strong>
                </div>
                <div className="rounded-kaja border border-slate-700/70 bg-slate-950/50 px-3 py-2">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Valor total
                  </span>
                  <strong className="text-lg text-kaja-yellow">{formatMoney(totalHoy)}</strong>
                </div>
              </div>

              <ul className="max-h-[280px] space-y-2 overflow-y-auto pr-1">
                {colaHoyVentas.map((venta) => (
                  <li
                    key={venta.client_uuid}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-kaja border border-dashed border-amber-400/40 bg-amber-950/20 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <strong className="block truncate text-[12.5px] text-amber-100">
                        {venta.estado === 'CONFLICTO'
                          ? `CONFLICTO ${venta.client_uuid.slice(0, 8).toUpperCase()}`
                          : `PEND-${venta.client_uuid.slice(0, 8).toUpperCase()}`}
                      </strong>
                      <small className="text-[11px] text-amber-300/80">
                        {formatDateTime(venta.fecha_local)} · sin sincronizar
                      </small>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                      {venta.estado === 'CONFLICTO' ? 'Revisar' : 'En cola'}
                    </span>
                    <span className="font-bold text-amber-200">{formatMoney(venta.total)}</span>
                  </li>
                ))}
                {/* Todas las facturas del dia (sin tope de 8): la lista ya
                    tiene scroll con `max-h`. */}
                {ventasHoy.map((factura) => (
                  <li
                    key={factura.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-kaja border border-slate-800/80 bg-slate-950/40 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <strong className="block truncate text-[12.5px] text-slate-100">
                        {factura.numero_factura}
                      </strong>
                      <small className="text-[11px] text-slate-500">
                        {formatDateTime(factura.fecha_creacion)}
                      </small>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void verFactura(factura.id)}
                        className="rounded border border-slate-500/50 bg-slate-800/80 px-2 py-1 text-[10px] font-bold text-slate-100 hover:border-kaja-blue/60"
                      >
                        Ver
                      </button>
                      {factura.estado === 'EMITIDA' && puedeAnular ? (
                        <button
                          type="button"
                          onClick={() => void anularFactura(factura.id)}
                          className="rounded border border-amber-400/50 bg-amber-950/50 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-300"
                        >
                          Anular
                        </button>
                      ) : null}
                      {factura.estado === 'EMITIDA' && puedeEliminar ? (
                        <button
                          type="button"
                          onClick={() => void eliminarFactura(factura.id)}
                          title="Anular lógicamente (estado ANULADA)"
                          className="rounded border border-red-400/50 bg-red-950/50 px-2 py-1 text-[10px] font-bold text-red-200 hover:border-red-300"
                        >
                          Eliminar
                        </button>
                      ) : null}
                    </div>
                    <span className="font-bold text-kaja-yellow">{formatMoney(factura.total)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* TABLA DE FACTURAS */}
      <section className="kaja-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">Reporte de facturas</h2>
            <p className="text-[11px] text-slate-500">Guardadas en el servidor</p>
          </div>
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone="green">{formatNumber(facturasEmitidas)} emitida(s)</Badge>
            <Badge tone="red">{formatNumber(facturasAnuladas)} anulada(s)</Badge>
            <Badge tone="slate">{formatNumber(facturasTodas.length)} total</Badge>
            {facturasPendientes > 0 ? (
              <Badge tone="gold">
                {formatNumber(facturasPendientes)} sin cargar — exporta el rango o reduce el intervalo
              </Badge>
            ) : null}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={desde}
            onChange={(event) => setDesde(event.target.value)}
            aria-label="Fecha inicial"
            className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
          />
          <input
            type="date"
            value={hasta}
            onChange={(event) => setHasta(event.target.value)}
            aria-label="Fecha final"
            className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
          />
          <select
            value={estadoFactura}
            onChange={(event) => { setEstadoFactura(event.target.value as 'todas' | 'EMITIDA' | 'ANULADA'); setPageFacturas(1); }}
            aria-label="Filtrar por estado"
            className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
          >
            <option value="todas">Todas</option>
            <option value="EMITIDA">Emitida</option>
            <option value="ANULADA">Anulada</option>
          </select>
          <input
            type="text"
            value={buscarFactura}
            onChange={(event) => {
              setBuscarFactura(event.target.value);
              setPageFacturas(1);
            }}
            placeholder="Buscar N° factura"
            aria-label="Buscar número de factura"
            className="h-9 min-w-[180px] rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none"
          />
          <Button
            size="sm"
            disabled={!puedeVer}
            onClick={aplicarFiltro}
          >
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" /> Buscar
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="sm:ml-auto"
            loading={exportando}
            disabled={!puedeVer}
            onClick={() => void exportarVentas()}
          >
            <i className="fa-solid fa-file-excel text-emerald-300" aria-hidden="true" /> Exportar
            reporte a Excel
          </Button>
        </div>

        <div className="mt-3 overflow-x-auto rounded-kaja border border-kaja-yellow/20">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead className="bg-slate-900">
              <tr className="text-[11px] uppercase tracking-wide text-slate-200">
                <th className="border border-kaja-yellow/20 px-3 py-2 text-left font-bold">N°</th>
                <th className="border border-kaja-yellow/20 px-3 py-2 text-left font-bold">
                  <button
                    type="button"
                    onClick={() => cambiarOrden('fecha')}
                    className="inline-flex items-center gap-1 hover:text-kaja-blue"
                  >
                    Fecha
                    {sortFactura === 'fecha' ? (
                      <i
                        className={
                          sortDir === 'asc' ? 'fa-solid fa-arrow-up' : 'fa-solid fa-arrow-down'
                        }
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                </th>
                <th className="border border-kaja-yellow/20 px-3 py-2 text-left font-bold">Caja</th>
                <th className="border border-kaja-yellow/20 px-3 py-2 text-left font-bold">Pago</th>
                <th className="border border-kaja-yellow/20 px-3 py-2 text-left font-bold">
                  Estado
                </th>
                <th className="border border-kaja-yellow/20 px-3 py-2 text-right font-bold">
                  <button
                    type="button"
                    onClick={() => cambiarOrden('total')}
                    className="inline-flex items-center gap-1 hover:text-kaja-blue"
                  >
                    Total
                    {sortFactura === 'total' ? (
                      <i
                        className={
                          sortDir === 'asc' ? 'fa-solid fa-arrow-up' : 'fa-solid fa-arrow-down'
                        }
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                </th>
                <th className="border border-kaja-yellow/20 px-3 py-2 text-left font-bold">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {!puedeVer ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Sin permiso <b>VENTA_VER</b> para consultar facturas.
                  </td>
                </tr>
              ) : facturasQuery.isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    <Spinner className="mr-2 h-4 w-4 align-middle text-kaja-blue" /> Cargando
                    facturas...
                  </td>
                </tr>
              ) : facturasQuery.isError ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-red-300">
                    {facturasQuery.error instanceof Error
                      ? facturasQuery.error.message
                      : 'No se pudieron cargar las facturas'}
                  </td>
                </tr>
              ) : facturasVisibles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Sin facturas guardadas en ese rango.
                  </td>
                </tr>
              ) : (
                facturasVisibles.map((factura) => {
                  const emitida = factura.estado === 'EMITIDA';
                  return (
                    <tr
                      key={factura.id}
                      className="border-t border-slate-800/80 odd:bg-slate-950/40 hover:bg-slate-900/60"
                    >
                      <td className="px-3 py-2 font-mono text-xs text-slate-200">
                        {factura.numero_factura}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {formatDateTime(factura.fecha_creacion)}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {factura.caja || 'Caja principal'}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {factura.metodo_pago || 'EFECTIVO'}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={emitida ? 'green' : 'red'}>{factura.estado}</Badge>
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-kaja-yellow">
                        {formatMoney(factura.total)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void verFactura(factura.id)}
                            className="rounded border border-slate-500/50 bg-slate-800/80 px-2 py-1 text-[10px] font-bold text-slate-100 hover:border-kaja-blue/60"
                          >
                            Ver
                          </button>
                          {emitida && puedeAnular ? (
                            <button
                              type="button"
                              onClick={() => void anularFactura(factura.id)}
                              className="rounded border border-amber-400/50 bg-amber-950/50 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-300"
                            >
                              Anular
                            </button>
                          ) : null}
                          {!emitida && puedeEliminar ? (
                            <button
                              type="button"
                              onClick={() => void purgarFactura(factura.id, factura.numero_factura)}
                              title="Borrar definitivamente (irreversible)"
                              className="rounded border border-red-500/60 bg-red-600/80 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-500"
                            >
                              Borrar definitivo
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            {formatNumber(facturas.length)} factura(s) · {pageCount} página(s)
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setPageFacturas((actual) => Math.max(1, actual - 1))}
            >
              Anterior
            </Button>
            <span className="min-w-[110px] text-center text-xs font-semibold text-slate-300">
              Página {currentPage} de {pageCount}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={currentPage >= pageCount}
              onClick={() => setPageFacturas((actual) => Math.min(pageCount, actual + 1))}
            >
              Siguiente
            </Button>
          </div>
        </div>
      </section>

      {/* ARQUEO DEL DÍA */}
      <ArqueoModal
        open={arqueoOpen}
        onClose={() => setArqueoOpen(false)}
        fechaInicial={hoy}
        empresaNombre={empresaLabel}
        usuarioNombre={usuarioLabel}
        bloquearSiOffline={colaHoy.pendientes > 0}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['caja'] });
          reiniciarParaNuevoDia();            /* vaciar pantalla + nuevo día */
          onNavigate?.('cierres-caja');       /* queda en la pestaña de cierres */
        }}
      />

      {/* MODAL DE FACTURA */}
      <Modal
        open={facturaModal && Boolean(ultimaFactura)}
        title={
          ultimaFactura
            ? `Venta registrada: ${invoiceNumber(ultimaFactura)}`
            : 'Factura'
        }
        onClose={() => setFacturaModal(false)}
        size="lg"
        footer={
          ultimaFactura ? (
            <>
              <Button variant="secondary" onClick={() => imprimirFactura(ultimaFactura)}>
                <i className="fa-solid fa-print text-kaja-yellow" aria-hidden="true" /> Imprimir /
                PDF
              </Button>
              <Button
                variant="secondary"
                onClick={() => exportarFacturaIndividual(ultimaFactura)}
              >
                <i className="fa-solid fa-file-excel text-emerald-300" aria-hidden="true" />{' '}
                Exportar esta venta
              </Button>
              <Button variant="ghost" onClick={() => setFacturaModal(false)}>
                Cerrar
              </Button>
            </>
          ) : null
        }
      >
        {ultimaFactura ? (
          <div className="space-y-3">
            <div className="rounded-kaja border border-emerald-400/40 bg-emerald-950/30 px-4 py-3 text-center">
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-emerald-200">
                <i className="fa-solid fa-circle-check" aria-hidden="true" /> Venta registrada
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Total a pagar
              </div>
              <div className="text-3xl font-extrabold text-white">
                {formatMoney(ultimaFactura.total)}
              </div>
              <div className="text-[11px] text-slate-400">Gracias por su compra</div>
            </div>
            <InvoiceTicket factura={ultimaFactura} empresa={empresa} cajero={cajeroLabel} />

            {(can('VENTA_DEVOLUCION') || can('VENTA_ANULAR')) && ultimaFactura.id ? (
              <div className="rounded-kaja border border-kaja-yellow/30 bg-kaja-yellow/5 p-3 text-xs text-slate-300">
                <div className="flex items-center gap-2 font-semibold text-kaja-yellow">
                  <i className="fa-solid fa-rotate-left" aria-hidden="true" /> Devolución parcial / nota crédito
                </div>
                <div className="mt-2 space-y-1.5">
                  {(ultimaFactura.detalles || []).map((detalle) => (
                    <label key={detalle.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate">{detalle.nombre_producto}</span>
                      <span className="text-slate-500">/ {detalle.cantidad}</span>
                      <input
                        type="number"
                        min={0}
                        max={detalle.cantidad}
                        value={devolucionItems[detalle.producto_id || 0] || ''}
                        onChange={(event) =>
                          setDevolucionItems((prev) => ({
                            ...prev,
                            [detalle.producto_id || 0]: event.target.value
                          }))
                        }
                        placeholder="0"
                        className="h-8 w-16 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-right text-white"
                      />
                    </label>
                  ))}
                  <input
                    value={devolucionMotivo}
                    onChange={(event) => setDevolucionMotivo(event.target.value)}
                    placeholder="Motivo (opcional)"
                    className="h-8 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-white"
                  />
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="gold"
                      loading={devolucionBusy}
                      onClick={async () => {
                        const items = Object.entries(devolucionItems)
                          .map(([id, cantidad]) => ({ producto_id: Number(id), cantidad: Number(cantidad) }))
                          .filter((item) => item.cantidad > 0);
                        if (!items.length) {
                          toast.warn('Indica la cantidad a devolver.');
                          return;
                        }
                        setDevolucionBusy(true);
                        try {
                          const respuesta = await api.ventas.devolucion(ultimaFactura.id!, items, devolucionMotivo);
                          setDevolucionNota(respuesta.data.numero_nota);
                          setDevolucionItems({});
                          setDevolucionMotivo('');
                          toast.ok(`Nota crédito ${respuesta.data.numero_nota} generada`);
                          refrescarVentas();
                        } catch (error) {
                          toast.error(error instanceof ApiError ? error.message : 'No se pudo registrar la devolución');
                        } finally {
                          setDevolucionBusy(false);
                        }
                      }}
                    >
                      Registrar devolución
                    </Button>
                    {devolucionNota ? <span className="text-emerald-300">Nota: {devolucionNota}</span> : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
