import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Producto, Venta } from '../../lib/types';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  todayISO,
  toNumber
} from '../../lib/format';
import { exportInvoiceCsv, invoiceNumber, printInvoice } from '../../lib/invoice';
import { useProducts } from '../hooks/useInventario';
import { useCierreCaja, useUltimoCierre, fechaUltimoCierre } from '../hooks/useCierreCaja';
import { useAuth } from '../store/auth';
import { Button, Modal, Select, Spinner, useToast } from '../components/ui';
import { InvoiceTicket } from '../components/InvoiceTicket';
import { PrintFormatSelect } from '../components/PrintFormatSelect';
import { ArqueoModal } from '../components/ArqueoModal';
import type { Section } from '../layout/Shell';
import { encolarVenta, resumenColaHoy, suscribirCola, type VentaOffline } from '../../lib/offline/cola';
import { sincronizarCola } from '../../lib/offline/sync';
import { calcularSubtotal, calcularTotales, ivaTasaEmpresa, roundCOP, TOLERANCIA_PAGO } from '../../lib/money';

/* =========================================================================
   PUNTO DE VENTA  -  paridad con la sección `ventas` del panel legacy
   (legacy panel/js/main.js:2574-3348).

   Conserva:
   - Búsqueda/escáner de productos y grid de acceso rápido.
   - Carrito con control de stock, persistido en sessionStorage.
   - Subtotal, IVA 19 % y total con la misma fórmula del legacy.
   - Medios de pago y cálculo de cambio.
   - Factura electrónica con datos DIAN, CUFE e impresión / PDF.
   - Reporte diario del día (día COMPLETO, sin corte por hora de cierre) y
     cierres de caja. El histórico por rangos vive en la sección propia
     `ReporteFacturasPage` (filtros, orden y paginación EN EL SERVIDOR).
   - Ver, anular y eliminar con devoluci?n de stock: SOLO administrador
     y desarrollador (el cajero solo vende y consulta).
   - Exportación de ventas y de una factura individual.
   ========================================================================= */

const CART_KEY = 'kajaVentaActual';
const INVOICE_KEY = 'kajaFacturaActual';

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
  /* Cerrar caja por PERIODO (desde el último cierre) vía hook. */
  const cerrarCaja = useCierreCaja();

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

  type SaleDraft = {
    id: string;
    nombre: string;
    cart: CartItem[];
    metodoPago: string;
    aplicarIva: boolean;
    usarPagosMixtos: boolean;
    pagosMixtos: Array<{ metodo_pago: string; monto: string }>;
    recibido: string;
  };

  const DRAFTS_KEY = 'kaja_sales_drafts_v1';
  const crearDraft = (n: number, cartInicial: CartItem[] = []): SaleDraft => ({
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${n}`,
    nombre: `Venta ${n}`,
    cart: cartInicial,
    metodoPago: 'EFECTIVO',
    aplicarIva: false,
    usarPagosMixtos: false,
    pagosMixtos: [{ metodo_pago: 'EFECTIVO', monto: '' }],
    recibido: ''
  });

  const leerDraftsInicial = (): { drafts: SaleDraft[]; activeDraftId: string } => {
    try {
      const raw = JSON.parse(sessionStorage.getItem(DRAFTS_KEY) || 'null');
      if (raw && Array.isArray(raw.drafts) && raw.drafts.length > 0) {
        const drafts = raw.drafts as SaleDraft[];
        const activeDraftId = drafts.some((d) => d.id === raw.activeDraftId) ? raw.activeDraftId : drafts[0].id;
        return { drafts, activeDraftId };
      }
    } catch { /* noop */ }
    // Compat: carrito antiguo
    const base = crearDraft(1, leerCarrito());
    return { drafts: [base], activeDraftId: base.id };
  };

  const [draftsState] = useState(leerDraftsInicial);
  const [drafts, setDrafts] = useState<SaleDraft[]>(draftsState.drafts);
  const [activeDraftId, setActiveDraftId] = useState<string>(draftsState.activeDraftId);
  const activeDraftIdRef = useRef(activeDraftId);
  useEffect(() => { activeDraftIdRef.current = activeDraftId; }, [activeDraftId]);

  const activeDraft = drafts.find((d) => d.id === activeDraftId) || drafts[0];
  const updateActiveDraft = (updater: (d: SaleDraft) => SaleDraft) => {
    setDrafts((prev) => {
      const id = activeDraftIdRef.current;
      const target = prev.some((d) => d.id === id) ? id : prev[0]?.id;
      return prev.map((d) => (d.id === target ? updater(d) : d));
    });
  };

  useEffect(() => {
    try { sessionStorage.setItem(DRAFTS_KEY, JSON.stringify({ drafts, activeDraftId })); } catch { /* noop */ }
  }, [drafts, activeDraftId]);

  const nuevaVentaTab = () => {
    setDrafts((prev) => {
      const nextN = prev.length + 1;
      const draft = crearDraft(nextN);
      setActiveDraftId(draft.id);
      return [...prev, draft];
    });
  };

  const cerrarVentaTab = (id: string) => {
    setDrafts((prev) => {
      const target = prev.find((d) => d.id === id);
      if (target && target.cart.length > 0) {
        const ok = window.confirm(`Cerrar "${target.nombre}"? Tiene productos en el carrito.`);
        if (!ok) return prev;
      }
      const remaining = prev.filter((d) => d.id !== id);
      if (remaining.length === 0) {
        const fresh = crearDraft(1);
        setActiveDraftId(fresh.id);
        return [fresh];
      }
      if (activeDraftIdRef.current === id) {
        setActiveDraftId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
  };

  const cart = activeDraft?.cart || [];
  const setCart = (value: CartItem[] | ((prev: CartItem[]) => CartItem[])) => {
    updateActiveDraft((d) => ({ ...d, cart: typeof value === 'function' ? (value as (prev: CartItem[]) => CartItem[])(d.cart) : value }));
  };
  const metodoPago = activeDraft?.metodoPago || 'EFECTIVO';
  const setMetodoPago = (value: string | ((prev: string) => string)) => {
    updateActiveDraft((d) => ({ ...d, metodoPago: typeof value === 'function' ? (value as (p: string) => string)(d.metodoPago) : value }));
  };
  /* IVA seleccionable / apagado por defecto por venta (draft). */
  const aplicarIva = !!activeDraft?.aplicarIva;
  const setAplicarIva = (value: boolean | ((prev: boolean) => boolean)) => {
    updateActiveDraft((d) => ({ ...d, aplicarIva: typeof value === 'function' ? (value as (p: boolean) => boolean)(d.aplicarIva) : value }));
  };
  const usarPagosMixtos = !!activeDraft?.usarPagosMixtos;
  const setUsarPagosMixtos = (value: boolean | ((prev: boolean) => boolean)) => {
    updateActiveDraft((d) => ({ ...d, usarPagosMixtos: typeof value === 'function' ? (value as (p: boolean) => boolean)(d.usarPagosMixtos) : value }));
  };
  const pagosMixtos = activeDraft?.pagosMixtos || [{ metodo_pago: 'EFECTIVO', monto: '' }];
  const setPagosMixtos = (value: Array<{ metodo_pago: string; monto: string }> | ((prev: Array<{ metodo_pago: string; monto: string }>) => Array<{ metodo_pago: string; monto: string }>)) => {
    updateActiveDraft((d) => ({ ...d, pagosMixtos: typeof value === 'function' ? (value as (p: Array<{ metodo_pago: string; monto: string }>) => Array<{ metodo_pago: string; monto: string }>)(d.pagosMixtos) : value }));
  };
  const recibido = activeDraft?.recibido || '';
  const setRecibido = (value: string | ((prev: string) => string)) => {
    updateActiveDraft((d) => ({ ...d, recibido: typeof value === 'function' ? (value as (p: string) => string)(d.recibido) : value }));
  };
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

  /* ÚLTIMO CIERRE: viene del SERVIDOR (`GET /caja?tipo=CIERRE`), no de
     sessionStorage: sobrevive a cambiar de pestaña y refleja el cierre real.
     Solo es informativo (el reporte diario muestra el día completo). */
  const ultimoCierreQuery = useUltimoCierre();
  const ultimoCierre = ultimoCierreQuery.data ?? null;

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

  /* CERRAR CAJA: vaciar lo que hay en pantalla + invalidar + listo para el nuevo dia.
     NO borra ventas ni cierres en BD. */
  const reiniciarParaNuevoDia = useCallback(() => {
    const fresh = crearDraft(1);
    setDrafts([fresh]);
    setActiveDraftId(fresh.id);
    try { sessionStorage.removeItem(CART_KEY); } catch { /* noop */ }
    try { sessionStorage.removeItem(DRAFTS_KEY); } catch { /* noop */ }
    setBusqueda('');
    guardarFactura(null);
    setFacturaModal(false);
    setDevolucionItems({});
    setDevolucionMotivo('');
    setDevolucionNota('');
    setColaHoy({ pendientes: 0, conflictos: 0, total: 0, ventas: [] });
    setArqueoOpen(false);
    refrescarHoy();
    queryClient.cancelQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['caja'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['resumen-dia'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
  }, [guardarFactura, queryClient, refrescarHoy]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(document.fullscreenElement === posRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  /* -----------------------------------------------------------------------
     CONSULTAS
     ----------------------------------------------------------------------- */
  /* Listado del "Reporte diario": UNA sola pagina (500) del servidor; los
     totales REALES del dia salen de `resumenDia`. Antes se bajaban hasta
     20.000 facturas (40 paginas de 500) solo para pintar el dia. */
  const fetchVentasDelDia = () =>
    api.ventas.listar({
      desde: hoy,
      hasta: hoy,
      page: 1,
      pageSize: 500,
      /* multitenant: filtrar por empresa; CAJERO usa su empresa (backend igual). */
      empresa_id: empresa?.id ?? undefined
    });

  const ventasHoyQuery = useQuery({
    /* DIA COMPLETO: ya NO se acota por hora de cierre (`desde_ts`); el corte
       de jornada dejaba fuera del reporte todo lo vendido antes de cerrar.
       El snapshot del cierre sigue guardado en la pestana Cierres. */
    queryKey: ['sales', 'daily', hoy, empresa?.id ?? null],
    queryFn: fetchVentasDelDia,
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

  const refrescarVentas = useCallback(() => {
    /* I2: garantizar que la lista de facturas (para anular) y el reporte diario
       se refresquen tras crear/anular; invalida todo lo que cuelga de ['sales']. */
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    /* Asegurar REPORTE DIARIO + REPORTE DE FACTURAS (cajero y admin/mesas). */
    queryClient.invalidateQueries({ queryKey: ['sales', 'daily'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'daily-resumen'] });
    queryClient.invalidateQueries({ queryKey: ['sales', 'facturas'] });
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
      toast.ok(`Venta ${factura.numero_factura} registrada con ?xito`);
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
            'La venta qued? guardada en este equipo y se enviar? sola al recuperar la conexi?n'
          );
        } catch {
          toast.error('No hay conexi?n y el navegador no permiti? guardar la venta. Reintenta.');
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
        '?Anular esta factura? Quedar? registrada como ANULADA y el stock vuelve al inventario.'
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

  /* -----------------------------------------------------------------------
     EXPORTACIÓN E IMPRESIÓN
     ----------------------------------------------------------------------- */
  const exportarVentas = async () => {
    setExportando(true);
    try {
      await api.exportaciones.ventas({ desde: hoy, hasta: hoy });
      toast.ok('Ventas exportadas exitosamente a Excel');
    } catch (error) {
      /* Sin "respaldo" que baje decenas de miles de filas al navegador: si el
         servidor falla, se avisa (el reporte de facturas sigue paginado). */
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el reporte');
    } finally {
      setExportando(false);
    }
  };

  const imprimirFactura = (factura: Partial<Venta>) => {
    if (!printInvoice(factura, empresa, cajeroLabel, { documento: 'FACTURA' })) {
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

  const empresaLabel = empresa?.nombre || 'Empresa activa';

  return (
    <div className="space-y-5">
      {/* CABECERA */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            {rolLabel} - {usuarioLabel}
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-white">Punto de venta</h1>
          <p className="text-sm text-slate-400">
            Venta rápida con facturación y reportes por caja - {empresaLabel}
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
          <PrintFormatSelect />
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
          {sincronizando ? 'Sincronizando ventas pendientes...' : null}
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

      {/* VENTAS EN PARALELO (TABS) */}
      <div className="kaja-panel p-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {drafts.map((draft) => {
            const active = draft.id === activeDraft.id;
            const qty = draft.cart.reduce((sum, item) => sum + item.cantidad, 0);
            const totalDraft = draft.cart.reduce((sum, item) => sum + item.precio * item.cantidad, 0);
            return (
              <button
                key={draft.id}
                type="button"
                onClick={() => setActiveDraftId(draft.id)}
                className={`group flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${active ? 'border-kaja-yellow/70 bg-kaja-yellow/10 text-white' : 'border-slate-700/70 bg-slate-950/40 text-slate-300 hover:border-slate-500'}`}
                title={draft.nombre}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wide">{draft.nombre}</span>
                  <span className="block text-[10px] text-slate-400">{qty} item(s) - {formatMoney(totalDraft)}</span>
                </span>
                {drafts.length > 1 ? (
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => { e.stopPropagation(); cerrarVentaTab(draft.id); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); cerrarVentaTab(draft.id); } }}
                    className="rounded-md px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    aria-label={`Cerrar ${draft.nombre}`}
                  >
                    x
                  </span>
                ) : null}
              </button>
            );
          })}
          <Button variant="secondary" size="sm" onClick={nuevaVentaTab} className="shrink-0">
            + Nueva venta
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Puedes abrir varias ventas a la vez y cambiar entre pesta?as sin perder el carrito.</p>
      </div>

      {/* AREA PRINCIPAL DEL POS */}
      <div
        ref={posRef}
        className={
          fullscreen
            ? 'grid min-h-screen gap-4 overflow-auto bg-kaja-bg p-4 xl:grid-cols-[1.15fr_0.85fr]'
            : 'grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_0.85fr]'
        }
      >
        {/* BUSCADOR Y GRID DE PRODUCTOS */}
        <section className="kaja-panel flex min-h-0 flex-col p-3 sm:p-4 xl:min-h-[420px]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Buscar producto</h2>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Esc?ner / clic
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
              placeholder="C?digo o nombre del producto"
              aria-label="C?digo o nombre del producto"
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
                  ? 'No hay productos que coincidan con la b?squeda.'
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
                          {producto.codigo || 'Sin c?digo'} - Stock {formatNumber(stock)}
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
            {formatNumber(productosDisponibles.length)} productos activos - clic o Enter para
            agregar a la caja.
          </p>
        </section>

        {/* CAJA */}
        <section className="kaja-panel flex min-h-0 flex-col p-3 sm:p-4 xl:min-h-[420px]">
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

            {/* N?MERO GIGANTE VISIBLE PARA EL CLIENTE Y EL CAJERO */}
            <div className="my-2 font-mono text-5xl sm:text-6xl font-black tracking-tight text-white drop-shadow-[0_4px_22px_rgba(250,204,21,0.4)]">
              {formatMoney(total)}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 border-t border-slate-800/80 pt-2.5 text-xs sm:text-sm text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-bold text-white">
                <i className="fa-solid fa-cart-shopping text-kaja-blue text-xs" aria-hidden="true" />
                <span>{itemsCount} {itemsCount === 1 ? 'artículo' : 'art?culos'}</span>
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
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">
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
                  (se muestra el dia completo); el snapshot sigue en Cierres.
                  Fecha y hora del servidor (?ltimo CIERRE real): es el INICIO
                  del periodo abierto, asi que con solo la hora se prestaba a
                  confundir si el cierre fue ayer. */}
              {fechaUltimoCierre(ultimoCierre) ? (
                <span
                  className="rounded border border-slate-600/70 bg-slate-950/60 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-kaja-yellow/80"
                  title="Inicio del periodo abierto: desde este último cierre hasta ahora es lo que cubre el próximo cierre. El reporte de abajo muestra el día completo, sin cortes por hora."
                >
                  Último cierre:{' '}
                  {new Date(fechaUltimoCierre(ultimoCierre)!).toLocaleString('es-CO', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </span>
              ) : null}
              {/* ARQUEO: todos lo VEN (cajero = vista previa del periodo);
                  GUARDAR es solo admin. CIERRE DIARIO: cajero + admin. */}
              {puedeVer ? (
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
                  <i className="fa-solid fa-cash-register text-kaja-bg" aria-hidden="true" /> Arqueo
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
                      toast.warn(`Tienes ${colaHoy.pendientes} venta(s) sin sincronizar. Espera antes del cierre de caja.`);
                      return;
                    }
                    setCerrandoCaja(true);
                    try {
                      /* Preview del periodo ABIERTO (desde el ?ltimo cierre):
                         confirma con numeros reales y evita cerrar vacio. */
                      const preview = (await api.caja.arqueo()).data as unknown as {
                        ventas?: number;
                        total_general?: number;
                        desde?: string | null;
                      };
                      const nVentas = Number(preview.ventas || 0);
                      if (!nVentas) {
                        toast.warn('No hay ventas desde el último cierre. No hay nada que cerrar.');
                        return;
                      }
                      const desdeTxt = preview.desde
                        ? formatDateTime(preview.desde)
                        : 'el primer registro';
                      const confirmar = window.confirm(
                        `¿Cerrar caja?\n\nSe cerrará TODO lo vendido desde ${desdeTxt}:\n` +
                          `${nVentas} factura(s) por ${formatMoney(preview.total_general || 0)}.\n\n` +
                          'Quedará guardado en "Cierres de caja".'
                      );
                      if (!confirmar) return;
                      const r = await cerrarCaja();
                      toast.ok(r.mensaje || 'Caja cerrada');
                      reiniciarParaNuevoDia();          /* vaciar pantalla + nuevo día */
                      onNavigate?.('cierres-caja');     /* queda en la pestaña de cierres */
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'No se pudo cerrar la caja');
                    } finally {
                      setCerrandoCaja(false);
                    }
                  }}
                >
                  <i className="fa-solid fa-lock" aria-hidden="true" /> Cerrar caja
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
                        {formatDateTime(venta.fecha_local)} - sin sincronizar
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

      {/* ARQUEO (periodo abierto por defecto; el cajero solo previsualiza) */}
      <ArqueoModal
        open={arqueoOpen}
        onClose={() => setArqueoOpen(false)}
        fechaInicial={hoy}
        empresaNombre={empresaLabel}
        usuarioNombre={usuarioLabel}
        bloquearSiOffline={colaHoy.pendientes > 0}
        puedeGuardar={esAdminCierre}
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
              <PrintFormatSelect />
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
                  <i className="fa-solid fa-rotate-left" aria-hidden="true" /> Devoluci?n parcial / nota crédito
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
                          setDevolucionItems((prev) => ({ ...prev, [Number(detalle.producto_id || 0)]: event.target.value }))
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
                          setDevolucionNota((respuesta as any)?.data?.numero_nota || 'OK');
                          setDevolucionItems({});
                          setDevolucionMotivo('');
                          toast.ok(`Nota cr?dito ${(respuesta as any)?.data?.numero_nota || ''} generada`);
                          refrescarVentas();
                        } catch (error) {
                          toast.error(error instanceof ApiError ? error.message : 'No se pudo registrar la devoluci?n');
                        } finally {
                          setDevolucionBusy(false);
                        }
                      }}
                    >
                      Registrar devoluci?n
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
