import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Categoria, MovimientoInventario, Producto } from '../../lib/types';
import { formatDateTime, formatMoney, formatNumber, toNumber } from '../../lib/format';
import { safeGet, safeSet } from '../../lib/storage';
import { inferCategoryIcon, isFaClass } from '../../lib/categories';
import { useProducts, useCategories } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  Spinner,
  Textarea,
  useToast
} from '../components/ui';
import { CameraScanner } from '../components/CameraScanner';

/* =========================================================================
   INVENTARIO Ã¢â‚¬â€ paridad con la secciÃ³n `inventario` del panel legacy
   (legacy panel/js/main.js:3350-3684 y 993-1331).

   Conserva:
   - Filtro por categorÃ­a y atajo "Bajo stock" (stock <= 5).
   - BÃºsqueda por nombre, cÃ³digo, descripciÃ³n o categorÃ­a.
   - Filtros por columna estilo Excel.
   - Orden por producto, cÃ³digo, stock o precio.
   - PaginaciÃ³n en cliente de 20 por pÃ¡gina.
   - Lector de cÃ³digo de barras con autoenvÃ­o a los 400 ms.
   - CRUD de productos con cÃ³digo automÃ¡tico PRD-00001.
   - GestiÃ³n de categorÃ­as (crear, editar, desactivar).
   - ImportaciÃ³n Excel en base64, plantilla y exportaciÃ³n.
   ========================================================================= */

type SortCampo = 'id' | 'codigo' | 'nombre' | 'stock' | 'precio';
type SortDireccion = 'asc' | 'desc';
type ColumnaFiltro = 'codigo' | 'nombre' | 'categoria' | 'stock' | 'precio' | 'estado';

const PAGE_SIZE = 20;

function normalizar(texto: string | null | undefined): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function leerOrdenGuardado(): { campo: SortCampo; direccion: SortDireccion } {
  const raw = safeGet('kajaInventarioOrden') || '';
  const [campo, direccion] = raw.split('|');
  const campos: SortCampo[] = ['id', 'codigo', 'nombre', 'stock', 'precio'];
  return {
    campo: campos.includes(campo as SortCampo) ? (campo as SortCampo) : 'id',
    direccion: direccion === 'desc' ? 'desc' : 'asc'
  };
}

function leerComoBase64(archivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = () => reject(new Error('No se pudo leer el archivo'));
    lector.onload = () => {
      const resultado = String(lector.result || '');
      resolve(resultado.includes(',') ? resultado.split(',')[1] : resultado);
    };
    lector.readAsDataURL(archivo);
  });
}

function codigoSiguiente(productos: Producto[]): string {
  let maximo = 0;
  productos.forEach((producto) => {
    const id = Number(producto.id || 0);
    if (id > maximo) maximo = id;
    const match = String(producto.codigo || '').match(/PRD-(\d+)/i);
    if (match) {
      const numero = Number.parseInt(match[1], 10);
      if (numero > maximo) maximo = numero;
    }
  });
  return `PRD-${String(maximo + 1).padStart(5, '0')}`;
}

interface FormProducto {
  codigo: string;
  nombre: string;
  categoriaSel: string;
  categoriaManual: string;
  descripcion: string;
  precio_compra: string;
  precio: string;
  stock: string;
  activo: boolean;
  /* COMBO: agrupa componentes; al vender descuenta inventario de componentes. */
  es_combo: boolean;
  combo_items: Array<{ producto_id: number; cantidad: number }>;
}

function formVacio(productos: Producto[]): FormProducto {
  return {
    codigo: codigoSiguiente(productos),
    nombre: '',
    categoriaSel: '',
    categoriaManual: '',
    descripcion: '',
    precio_compra: '0',
    precio: '0',
    stock: '0',
    activo: true,
    es_combo: false,
    combo_items: []
  };
}

function formDesdeProducto(producto: Producto): FormProducto {
  return {
    codigo: producto.codigo || '',
    nombre: producto.nombre || '',
    categoriaSel: producto.categoria_id ? String(producto.categoria_id) : '',
    categoriaManual: '',
    descripcion: producto.descripcion || '',
    precio_compra: String(Number(producto.precio_compra || 0)),
    precio: String(Number(producto.precio || 0)),
    stock: String(Number(producto.stock || 0)),
    activo: Number(producto.activo ?? 1) === 1,
    es_combo: Number(producto.es_combo ?? 0) === 1 || producto.es_combo === true,
    combo_items: (producto.combo_items || []).map((c) => ({ producto_id: Number(c.producto_id), cantidad: Math.max(1, Math.trunc(Number(c.cantidad || 1))) }))
  };
}

export function InventoryPage() {
  const { empresa, role, user, isGuest, isPrivileged, isPro, can, isDeveloper } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const puedeCrear = !isGuest && (isPrivileged || can('PRODUCTO_CREAR'));
  const puedeEditar = !isGuest && (isPrivileged || can('PRODUCTO_EDITAR'));
  const puedeDesactivar = !isGuest && (isPrivileged || can('PRODUCTO_DESACTIVAR'));

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  /* DESARROLLADOR TOTAL: puede elegir OTRA empresa para ver/gestionar su
     inventario. empresaSel=null -> la empresa propia. eid se envia como
     empresa_id; el backend solo lo honra para desarrollador. */
  const [empresaSel, setEmpresaSel] = useState<number | null>(null);
  const empresasQuery = useQuery({
    queryKey: ['empresas', 'lista'],
    queryFn: api.empresas.listar,
    enabled: isDeveloper && !isGuest,
    staleTime: 60_000,
    retry: 1
  });
  const empresas = empresasQuery.data || [];
  const empresaPropia = empresa?.id != null ? Number(empresa.id) : null;
  const eid = isDeveloper ? (empresaSel ?? empresaPropia ?? undefined) : undefined;

  const productosQuery = useProducts(!isGuest, eid);
  const categoriasQuery = useCategories(!isGuest, eid);

  const productos = useMemo(() => productosQuery.data || [], [productosQuery.data]);
  const categorias = useMemo(() => categoriasQuery.data || [], [categoriasQuery.data]);

  /* CachÃ© compatible con el panel legacy durante la convivencia. */
  useEffect(() => {
    if (!isGuest && productosQuery.data) {
      safeSet('kajaProductos', JSON.stringify(productosQuery.data));
    }
  }, [productosQuery.data, isGuest]);

  const [activeCategory, setActiveCategory] = useState('Todos');
  const [search, setSearch] = useState('');
  const [filtros, setFiltros] = useState<Partial<Record<ColumnaFiltro, string>>>({});
  const ordenInicial = useMemo(leerOrdenGuardado, []);
  const [sortCampo, setSortCampo] = useState<SortCampo>(ordenInicial.campo);
  const [sortDireccion, setSortDireccion] = useState<SortDireccion>(ordenInicial.direccion);
  const [page, setPage] = useState(1);

  /* SelecciÃ³n mÃºltiple + zona de peligro */
  const [seleccionados, setSeleccionados] = useState<Set<number>>(new Set());
  const [procesandoMasa, setProcesandoMasa] = useState(false);
  /* ZONA DE PELIGRO COLAPSADA por defecto: es una acciÃ³n destructiva poco
     frecuente y ocupaba ~250 px debajo de la tabla, empujando el listado
     fuera de la pantalla. Se expande con un clic. */
  const [peligroAbierto, setPeligroAbierto] = useState(false);
  const puedeEliminarTodo = !isGuest && isPrivileged;

  const [productoEditando, setProductoEditando] = useState<Producto | null>(null);
  const [productoModalOpen, setProductoModalOpen] = useState(false);
  const [form, setForm] = useState<FormProducto>(() => formVacio([]));
  const [guardando, setGuardando] = useState(false);

  const [categoriasModalOpen, setCategoriasModalOpen] = useState(false);
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [categoriaEditandoId, setCategoriaEditandoId] = useState<number | null>(null);
  const [categoriaEditandoNombre, setCategoriaEditandoNombre] = useState('');
  const [creandoCategoria, setCreandoCategoria] = useState(false);

  const [barcode, setBarcode] = useState('');
  const [kardexProducto, setKardexProducto] = useState<Producto | null>(null);
  const [kardexData, setKardexData] = useState<MovimientoInventario[]>([]);
  const [kardexLoading, setKardexLoading] = useState(false);
  const [barcodeStatus, setBarcodeStatus] = useState<{ texto: string; tono: 'ok' | 'error' | 'warn' }>({
    texto: 'Listo',
    tono: 'ok'
  });
  const [limiteAviso, setLimiteAviso] = useState<string | null>(null);
  const barcodeTimer = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importando, setImportando] = useState(false);
  /* EXPORTAR: mientras se genera el Excel completo, spinner + botÃ³n deshabilitado. */
  const [exportando, setExportando] = useState(false);

  const refrescar = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['categories'] });
    /* El dashboard y los reportes dependen del inventario: se recalculan
       despuÃ©s de cada alta, ediciÃ³n, importaciÃ³n o escaneo. */
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
  }, [queryClient]);

  const cambiarSort = (campo: SortCampo) => {
    const siguiente: SortDireccion =
      sortCampo === campo && sortDireccion === 'asc' ? 'desc' : 'asc';
    setSortCampo(campo);
    setSortDireccion(siguiente);
    safeSet('kajaInventarioOrden', `${campo}|${siguiente}`);
  };

  const setFiltro = (columna: ColumnaFiltro, valor: string) => {
    setFiltros((prev) => ({ ...prev, [columna]: valor }));
    setPage(1);
  };

  const filtrados = useMemo(() => {
    let items = [...productos];

    if (activeCategory === 'Bajo stock') {
      items = items.filter((producto) => toNumber(producto.stock) <= 5);
    } else if (activeCategory && activeCategory !== 'Todos') {
      items = items.filter(
        (producto) => normalizar(producto.categoria || 'General') === normalizar(activeCategory)
      );
    }

    const q = normalizar(search);
    if (q) {
      items = items.filter(
        (producto) =>
          normalizar(producto.nombre).includes(q) ||
          normalizar(producto.codigo).includes(q) ||
          normalizar(producto.descripcion).includes(q) ||
          normalizar(producto.categoria).includes(q)
      );
    }

    Object.entries(filtros).forEach(([columna, valor]) => {
      if (!valor) return;
      const v = normalizar(valor);
      items = items.filter((producto) => {
        if (columna === 'estado') {
          const estado = Number(producto.activo ?? 1) === 1 ? 'Activo' : 'Inactivo';
          return normalizar(estado).includes(v);
        }
        const campo = columna as keyof Producto;
        return normalizar(String(producto[campo] ?? '')).includes(v);
      });
    });

    const copia = [...items];
    copia.sort((a, b) => {
      const va = a[sortCampo] ?? a.codigo ?? a.nombre ?? a.categoria ?? '';
      const vb = b[sortCampo] ?? b.codigo ?? b.nombre ?? b.categoria ?? '';
      const numA = Number(va);
      const numB = Number(vb);
      const esNumero = !Number.isNaN(numA) && !Number.isNaN(numB);
      if (esNumero) {
        return sortDireccion === 'asc' ? numA - numB : numB - numA;
      }
      return sortDireccion === 'asc'
        ? String(va).localeCompare(String(vb), 'es')
        : String(vb).localeCompare(String(va), 'es');
    });
    return copia;
  }, [productos, activeCategory, search, filtros, sortCampo, sortDireccion]);

  const pageCount = Math.max(1, Math.ceil(filtrados.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = filtrados.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  /* -----------------------------------------------------------------------
     LECTOR DE CÃ“DIGO DE BARRAS
     Los lectores USB actÃºan como teclado: se espera 400 ms sin teclas para
     considerar terminado el envÃ­o, igual que el legacy.
     ----------------------------------------------------------------------- */
  const procesarCodigo = useCallback(
    async (codigo: string) => {
      const limpio = codigo.trim();
      if (limpio.length < 8 || limpio.length > 13) {
        setBarcodeStatus({ texto: 'CÃ³digo invÃ¡lido', tono: 'warn' });
        window.setTimeout(() => setBarcodeStatus({ texto: 'Listo', tono: 'ok' }), 2000);
        return;
      }

      setBarcodeStatus({ texto: 'Procesando...', tono: 'warn' });
      try {
        const resultado = await api.productos.scanner(limpio, eid);
        const ok = Boolean((resultado as { exito?: boolean }).exito);
        if (ok) {
          const nombre = String((resultado as { nombre?: string }).nombre || '');
          setBarcodeStatus({ texto: `OK: ${nombre}`, tono: 'ok' });
          toast.ok(`Producto "${nombre}" actualizado desde escÃ¡ner`);
          refrescar();
        } else {
          const mensaje = String((resultado as { mensaje?: string }).mensaje || '');
          setBarcodeStatus({ texto: 'No encontrado', tono: 'error' });
          toast.error(mensaje || 'CÃ³digo no encontrado en esta empresa');
        }
      } catch (error) {
        setBarcodeStatus({ texto: 'Error', tono: 'error' });
        toast.error(error instanceof Error ? error.message : 'Error al procesar cÃ³digo de barras');
      } finally {
        window.setTimeout(() => setBarcodeStatus({ texto: 'Listo', tono: 'ok' }), 3000);
      }
    },
    [refrescar, toast]
  );

  useEffect(() => {
    if (!barcode.trim()) return;
    if (barcodeTimer.current) window.clearTimeout(barcodeTimer.current);
    barcodeTimer.current = window.setTimeout(() => {
      const codigo = barcode.trim();
      setBarcode('');
      void procesarCodigo(codigo);
    }, 400);
    return () => {
      if (barcodeTimer.current) window.clearTimeout(barcodeTimer.current);
    };
  }, [barcode, procesarCodigo]);

  /* -----------------------------------------------------------------------
     PRODUCTOS
     ----------------------------------------------------------------------- */
  const abrirNuevo = () => {
    setProductoEditando(null);
    setForm(formVacio(productos));
    setProductoModalOpen(true);
  };

  const abrirEditar = (producto: Producto) => {
    setProductoEditando(producto);
    setForm(formDesdeProducto(producto));
    setProductoModalOpen(true);
  };

  const abrirKardex = async (producto: Producto) => {
    setKardexProducto(producto);
    setKardexData([]);
    setKardexLoading(true);
    try {
      const respuesta = await api.productos.movimientos(Number(producto.id), eid);
      setKardexData(respuesta.data || []);
    } catch {
      toast.error('No se pudo cargar el kardex del producto.');
    } finally {
      setKardexLoading(false);
    }
  };

  const cerrarProducto = () => {
    if (guardando) return;
    setProductoModalOpen(false);
    setProductoEditando(null);
  };

  const utilidad = useMemo(() => {
    const compra = Number(form.precio_compra || 0);
    const venta = Number(form.precio || 0);
    const diferencia = venta - compra;
    const porcentaje = venta > 0 ? ((diferencia / venta) * 100).toFixed(1) : '0';
    return { diferencia, porcentaje };
  }, [form.precio_compra, form.precio]);

  const guardarProducto = async () => {
    if (!form.nombre.trim()) {
      toast.warn('Escribe el nombre del producto');
      return;
    }

    const manual = form.categoriaManual.trim();
    const categoriaSeleccionada = categorias.find(
      (categoria) => String(categoria.id) === String(form.categoriaSel)
    );
    const nombreCategoria = manual || categoriaSeleccionada?.nombre || '';
    const esGeneral = !nombreCategoria || normalizar(nombreCategoria) === 'general';

    const payload = {
      codigo: form.codigo.trim(),
      nombre: form.nombre.trim(),
      categoria_id: esGeneral || manual ? null : Number(form.categoriaSel) || null,
      categoria: esGeneral ? 'General' : nombreCategoria,
      descripcion: form.descripcion.trim(),
      precio_compra: Number(form.precio_compra || 0),
      precio: Number(form.precio || 0),
      stock: Number(form.stock || 0),
      activo: form.activo ? 1 : 0,
      /* COMBO */
      es_combo: form.es_combo ? 1 : 0,
      combo_items: form.es_combo
        ? form.combo_items.filter((c) => c.producto_id && c.cantidad > 0).map((c) => ({ producto_id: Number(c.producto_id), cantidad: Math.max(1, Math.trunc(Number(c.cantidad || 1))) }))
        : []
    };

    if (form.es_combo) {
      const comps = form.combo_items.filter((c) => c.producto_id && c.cantidad > 0);
      const selfId = productoEditando?.id != null ? Number(productoEditando.id) : null;
      if (!comps.length) { toast.warn('Un combo necesita al menos un componente vÃ¡lido (producto + cantidad).'); return; }
      if (selfId != null && comps.some((c) => Number(c.producto_id) === selfId)) { toast.warn('Un combo no puede incluirse a sÃ­ mismo.'); return; }
    }

    setGuardando(true);
    try {
      if (productoEditando?.id) {
        await api.productos.actualizar(productoEditando.id, payload, eid);
        toast.ok('Producto actualizado correctamente');
      } else {
        await api.productos.crear(payload, eid);
        toast.ok('Producto registrado correctamente');
      }
      setProductoModalOpen(false);
      setProductoEditando(null);
      setLimiteAviso(null);
      refrescar();
    } catch (error) {
      if (error instanceof ApiError && error.codigo === 'LIMITE_PRODUCTOS') {
        setLimiteAviso(error.message);
      }
      toast.error(error instanceof Error ? error.message : 'Error al guardar el producto');
    } finally {
      setGuardando(false);
    }
  };

  const eliminarProducto = async (producto: Producto) => {
    const id = Number(producto.id || 0);
    if (!id) {
      toast.error('ID de producto invÃ¡lido');
      return;
    }
    const inactivo = Number(producto.activo ?? 1) === 0;
    const mensaje = inactivo
      ? `Â¿ELIMINAR "${producto.nombre}" DE FORMA DEFINITIVA?\n\nEsta acciÃ³n no se puede deshacer. Se borrarÃ¡ tambiÃ©n su historial de movimientos.`
      : `Â¿DESACTIVAR "${producto.nombre}"?\n\nDejarÃ¡ de aparecer en el catÃ¡logo, pero conservarÃ¡ sus ventas e historial. Puedes volver a activarlo editÃ¡ndolo.`;
    if (!window.confirm(mensaje)) return;

    try {
      if (inactivo) {
        await api.productos.eliminar(id, true, eid);
        toast.ok('Producto eliminado definitivamente');
      } else {
        await api.productos.eliminar(id, false, eid);
        toast.ok('Producto desactivado (conserva su historial)');
      }
      if (inactivo) safeSet('kajaProductos', '[]');
      refrescar();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Error al eliminar. Verifica permisos de editor o administrador.'
      );
    }
  };

  /* -----------------------------------------------------------------------
     SELECCIÃ“N MÃšLTIPLE + ZONA DE PELIGRO
     ----------------------------------------------------------------------- */
  const idsVisibles = useMemo(() => visibles.map((p) => Number(p.id)).filter((id) => id > 0), [visibles]);
  const idsFiltrados = useMemo(() => filtrados.map((p) => Number(p.id)).filter((id) => id > 0), [filtrados]);

  const toggleSeleccion = (id: number) => {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSeleccionPagina = () => {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      const todos = idsVisibles.every((id) => next.has(id)) && idsVisibles.length > 0;
      idsVisibles.forEach((id) => (todos ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const seleccionarTodosFiltrados = () => setSeleccionados(new Set(idsFiltrados));
  const limpiarSeleccion = () => setSeleccionados(new Set());

  const eliminarMasivo = async (opciones: { definitivo: boolean; todos?: boolean }) => {
    const ids = [...seleccionados];
    const cantidad = opciones.todos ? productos.length : ids.length;

    if (!opciones.todos && ids.length === 0) {
      toast.warn('Selecciona al menos un producto');
      return;
    }

    const accion = opciones.definitivo ? 'ELIMINAR DEFINITIVAMENTE' : 'desactivar';
    const alcance = opciones.todos ? `TODOS los productos (${formatNumber(cantidad)})` : `${ids.length} producto(s) seleccionado(s)`;
    if (
      !window.confirm(
        `Â¿${accion} ${alcance}?\n\n` +
          (opciones.definitivo
            ? 'Esta acciÃ³n NO se puede deshacer. Se borran los productos; las ventas anteriores conservan su historial.'
            : 'Se marcarÃ¡n como inactivos, desaparecen del catÃ¡logo y conservan su historial.')
      )
    ) {
      return;
    }

    let confirmar: string | undefined;
    if (opciones.todos) {
      const texto = window.prompt('Para confirmar, escribe ELIMINAR en mayÃºsculas');
      if ((texto || '').trim().toUpperCase() !== 'ELIMINAR') {
        toast.warn('Cancelado: no escribiste ELIMINAR');
        return;
      }
      confirmar = 'ELIMINAR';
    } else if (opciones.definitivo) {
      /* Segunda confirmaciÃ³n explÃ­cita para borrado permanente. */
      if (!window.confirm(`Â¿Seguro de BORRAR PERMANENTEMENTE ${ids.length} producto(s)? No hay vuelta atrÃ¡s.`)) {
        return;
      }
    }

    setProcesandoMasa(true);
    try {
      const respuesta = await api.productos.eliminarMasivo({
        ids,
        definitivo: opciones.definitivo,
        todos: opciones.todos,
        confirmar
      }, eid);
      toast.ok(respuesta.mensaje || 'OperaciÃ³n completada');
      limpiarSeleccion();
      refrescar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo procesar la selecciÃ³n');
    } finally {
      setProcesandoMasa(false);
    }
  };

  /* -----------------------------------------------------------------------
     CATEGORÃAS
     ----------------------------------------------------------------------- */
  const crearCategoria = async () => {
    const nombre = nuevaCategoria.trim();
    if (!nombre) return;
    setCreandoCategoria(true);
    try {
      await api.categorias.crear(nombre, inferCategoryIcon(nombre), eid);
      setNuevaCategoria('');
      toast.ok('CategorÃ­a creada correctamente');
      refrescar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la categorÃ­a');
    } finally {
      setCreandoCategoria(false);
    }
  };

  const guardarCategoria = async () => {
    if (!categoriaEditandoId) return;
    const nombre = categoriaEditandoNombre.trim();
    if (!nombre) return;
    try {
      await api.categorias.actualizar(categoriaEditandoId, nombre, inferCategoryIcon(nombre), eid);
      setCategoriaEditandoId(null);
      setCategoriaEditandoNombre('');
      toast.ok('CategorÃ­a actualizada correctamente');
      refrescar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la categorÃ­a');
    }
  };

  const desactivarCategoria = async (categoria: Categoria) => {
    if (!window.confirm(`Â¿Deseas desactivar la categorÃ­a "${categoria.nombre}"?`)) return;
    try {
      await api.categorias.cambiarEstado(categoria.id, 0, eid);
      toast.ok('CategorÃ­a desactivada');
      refrescar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo desactivar la categorÃ­a');
    }
  };

  /* -----------------------------------------------------------------------
     EXCEL
     ----------------------------------------------------------------------- */
  const importarArchivo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = event.target.files?.[0];
    event.target.value = '';
    if (!archivo) return;

    if (
      !window.confirm(
        `Â¿Cargar "${archivo.name}"?\n\nLos productos cuyo cÃ³digo ya exista se actualizarÃ¡n; los demÃ¡s se crearÃ¡n.`
      )
    ) {
      return;
    }

    setImportando(true);
    try {
      const base64 = await leerComoBase64(archivo);
      const respuesta = await api.productos.importar(base64, eid);
      const creados = Number(respuesta.creados || 0);
      const actualizados = Number(respuesta.actualizados || 0);
      const omitidos = Number(respuesta.omitidos || 0);

      toast.ok(`Carga completa: ${creados} nuevo(s) y ${actualizados} actualizado(s)`);
      if (omitidos) {
        const detalle = (respuesta.errores || [])
          .slice(0, 3)
          .map((error) => `fila ${error.fila}: ${error.mensaje}`)
          .join(' | ');
        toast.warn(`${omitidos} fila(s) omitidas. ${detalle}`);
      }
      refrescar();
    } catch (error) {
      if (error instanceof ApiError && error.codigo === 'LIMITE_PRODUCTOS') {
        setLimiteAviso(error.message);
      }
      toast.error(error instanceof Error ? error.message : 'No se pudo importar el archivo');
    } finally {
      setImportando(false);
    }
  };

  const exportar = async () => {
    setExportando(true);
    try {
      await api.exportaciones.inventario();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar');
    } finally {
      setExportando(false);
    }
  };

  const descargarPlantilla = async () => {
    try {
      await api.productos.plantilla(eid);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo descargar la plantilla');
    }
  };

  const empresaLabel = empresa?.nombre || empresa?.nit || 'Empresa activa';
  const categoriasFiltro = categorias.filter(
    (categoria) => normalizar(categoria.nombre) !== 'general'
  );

  return (
    <div className="space-y-5">
      {/* CABECERA UNIFICADA */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            {rolLabel} Â· {usuarioLabel}
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-white">Inventario</h1>
          <p className="text-sm text-slate-400">Productos registrados en la empresa</p>
          {/* DESARROLLADOR TOTAL: elegir otra empresa para ver/gestionar su inventario */}
          {isDeveloper ? (
            <label className="mt-2 block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Empresa</span>
              <select
                value={eid ?? ''}
                onChange={(e) => setEmpresaSel(e.target.value ? Number(e.target.value) : null)}
                className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white"
              >
                {empresaPropia != null ? <option value={empresaPropia}>{empresa?.nombre || 'Empresa propia'} (propia)</option> : null}
                {empresas
                  .filter((emp) => Number(emp.id) !== empresaPropia)
                  .map((emp) => (
                    <option key={emp.id} value={Number(emp.id)}>
                      {emp.nombre || `Empresa ${emp.id}`}{emp.nit ? ` Â· ${emp.nit}` : ''}
                    </option>
                  ))}
              </select>
              <span className="mt-1 block text-[11px] text-slate-500">Gestionando inventario de: {empresas.find((emp) => Number(emp.id) === Number(eid))?.nombre || empresa?.nombre || `Empresa ${eid}`}</span>
            </label>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-300 sm:inline-flex">
            <i className="fa-solid fa-circle-user text-kaja-blue" aria-hidden="true" />
            {usuarioLabel} Â· <b className="text-white">{rolLabel}</b>
          </span>
          {puedeEditar ? (
            <Button variant="secondary" size="sm" onClick={() => setCategoriasModalOpen(true)}>
              CategorÃ­as
            </Button>
          ) : null}
          {!isGuest ? (
            <>
              <Button variant="secondary" size="sm" onClick={descargarPlantilla}>
                Plantilla
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={importando}
                onClick={() => fileInputRef.current?.click()}
              >
                <i className="fa-solid fa-file-arrow-up" aria-hidden="true" /> Importar Excel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void exportar()}
                loading={exportando}
                aria-busy={exportando}
              >
                <i className="fa-solid fa-file-arrow-down" aria-hidden="true" /> Exportar
              </Button>
            </>
          ) : null}
          {puedeCrear ? (
            <Button size="sm" onClick={abrirNuevo}>
              Agregar producto
            </Button>
          ) : null}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        hidden
        onChange={importarArchivo}
      />

      {isGuest ? (
        <div className="rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 px-4 py-3 text-sm text-amber-100">
          <i className="fa-solid fa-eye mr-2" aria-hidden="true" />
          EstÃ¡s en modo invitado. El inventario se muestra en solo lectura.
        </div>
      ) : null}

      {!isPro && !isGuest && productos.length >= 50 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-kaja border border-kaja-yellow/50 bg-gradient-to-r from-kaja-yellow/15 to-kaja-blue/10 px-4 py-3 text-sm text-amber-100">
          <i className="fa-solid fa-crown text-kaja-yellow" aria-hidden="true" />
          <span className="flex-1">
            Tu plan FREE permite hasta 50 productos. Llevas {productos.length}. Activa PRO para productos ilimitados.
            {!isPro ? ' El plan actual es FREE.' : ''}
          </span>
          <a
            href="mailto:jnvillalba98@gmail.com?subject=Solicitar%20plan%20PRO%20KAJA"
            className="inline-flex h-9 items-center rounded-kaja bg-kaja-yellow px-3 text-xs font-bold text-kaja-bg hover:bg-kaja-yellow-strong"
          >
            Solicitar plan PRO
          </a>
        </div>
      ) : null}

      {!isPro && !isGuest ? (
        <div className="flex flex-wrap items-center gap-2 rounded-kaja border border-slate-700/60 bg-slate-900/40 px-4 py-2 text-xs text-slate-400">
          <i className="fa-solid fa-circle-info text-kaja-blue" aria-hidden="true" />
          <span>
            Plan FREE: hasta <b className="text-white">50 productos</b>. Llevas <b className="text-white">{productos.length}</b>.
            Activa PRO para productos ilimitados.
          </span>
          <a
            href="mailto:jnvillalba98@gmail.com?subject=Solicitar%20plan%20PRO%20KAJA"
            className="ml-auto inline-flex items-center gap-1 font-semibold text-kaja-yellow hover:underline"
          >
            <i className="fa-solid fa-crown" aria-hidden="true" /> Activar PRO
          </a>
        </div>
      ) : null}

      {limiteAviso ? (
        <div className="flex flex-wrap items-center gap-3 rounded-kaja border border-kaja-yellow/50 bg-gradient-to-r from-kaja-yellow/15 to-kaja-blue/10 px-4 py-3 text-sm text-amber-100">
          <i className="fa-solid fa-crown text-kaja-yellow" aria-hidden="true" />
          <span className="flex-1">
            {limiteAviso}
            {!isPro ? ' El plan actual es FREE.' : ''}
          </span>
          <a
            href="mailto:jnvillalba98@gmail.com?subject=Solicitar%20plan%20PRO%20KAJA"
            className="inline-flex h-9 items-center rounded-kaja bg-kaja-yellow px-3 text-xs font-bold text-kaja-bg hover:bg-kaja-yellow-strong"
          >
            Solicitar plan PRO
          </a>
          <button
            type="button"
            onClick={() => setLimiteAviso(null)}
            aria-label="Cerrar aviso"
            className="rounded p-1 text-slate-300 hover:text-white"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="kaja-panel p-4 lg:p-5">
        {/* FILTROS POR CATEGORÃA + BÃšSQUEDA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {['Todos', ...categoriasFiltro.map((categoria) => categoria.nombre), 'Bajo stock'].map(
              (categoria) => (
                <button
                  key={categoria}
                  type="button"
                  onClick={() => {
                    setActiveCategory(categoria);
                    setPage(1);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    activeCategory === categoria
                      ? 'border-transparent bg-gradient-to-r from-kaja-yellow to-kaja-yellow-strong text-kaja-bg shadow-[0_0_18px_rgba(250,204,21,0.26)]'
                      : 'border-kaja-yellow/25 bg-slate-950/70 text-slate-100 hover:border-kaja-blue/60'
                  }`}
                >
                  {categoria}
                </button>
              )
            )}
          </div>

          <div className="flex min-w-[260px] flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Buscar producto..."
              aria-label="Buscar producto"
              className="h-9 min-w-[180px] flex-1 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25"
            />
            <span title="Total de productos en la empresa"><Badge tone="slate">{formatNumber(productos.length)} productos</Badge></span>
            <Badge tone="blue">{formatNumber(filtrados.length)} productos</Badge>
            <Badge tone="slate">
              PÃ¡gina {currentPage} de {pageCount}
            </Badge>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Ordenar:
          </span>
          {(
            [
              ['nombre', 'Producto'],
              ['codigo', 'CÃ³digo'],
              ['stock', 'Stock'],
              ['precio', 'Precio']
            ] as Array<[SortCampo, string]>
          ).map(([campo, etiqueta]) => (
            <button
              key={campo}
              type="button"
              onClick={() => cambiarSort(campo)}
              className={`inline-flex items-center gap-1 rounded-kaja border px-2.5 py-1 text-xs font-semibold transition ${
                sortCampo === campo
                  ? 'border-kaja-blue/60 bg-kaja-blue/10 text-kaja-blue'
                  : 'border-slate-700/70 bg-slate-950/50 text-slate-300 hover:border-kaja-blue/50'
              }`}
            >
              {etiqueta}
              {sortCampo === campo ? (
                <i
                  className={sortDireccion === 'asc' ? 'fa-solid fa-arrow-up' : 'fa-solid fa-arrow-down'}
                  aria-hidden="true"
                />
              ) : null}
            </button>
          ))}
        </div>

        {/* LECTOR DE CÃ“DIGO DE BARRAS */}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-kaja border border-slate-700/70 bg-slate-950/50 p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <i className="fa-solid fa-barcode text-kaja-yellow" aria-hidden="true" />
            Lector de cÃ³digo de barras:
          </div>
          <div className="flex min-w-[240px] flex-1 items-center overflow-hidden rounded-kaja border border-slate-600/70 bg-slate-950/60">
            <span className="border-r border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300">
              SCAN
            </span>
            <input
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && barcode.trim()) {
                  event.preventDefault();
                  const codigo = barcode.trim();
                  setBarcode('');
                  void procesarCodigo(codigo);
                }
              }}
              placeholder="Escanear cÃ³digo de barras..."
              disabled={isGuest}
              autoComplete="off"
              spellCheck={false}
              aria-label="CÃ³digo de barras"
              className="h-9 flex-1 bg-transparent px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
            />
          </div>
          <Button
            size="sm"
            disabled={isGuest || !barcode.trim()}
            onClick={() => {
              const codigo = barcode.trim();
              setBarcode('');
              void procesarCodigo(codigo);
            }}
          >
            Leer
          </Button>
          {!isGuest ? <CameraScanner onCodigo={(codigo) => void procesarCodigo(codigo)} /> : null}
          <Badge tone={barcodeStatus.tono === 'ok' ? 'green' : barcodeStatus.tono === 'warn' ? 'gold' : 'red'}>
            {barcodeStatus.texto}
          </Badge>
        </div>

        {/* TABLA */}
        <div className="mt-4 overflow-hidden rounded-kaja border border-slate-700/60 bg-slate-900/40 shadow-[0_8px_30px_rgba(0,0,0,0.25)]">
          <div className="max-h-[calc(100vh-300px)] overflow-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm" aria-busy={productosQuery.isLoading}>
            <thead className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur">
              <tr className="text-[11px] uppercase tracking-wide text-slate-300">
                <th className="border-b border-slate-700/60 px-3 py-2.5 text-left font-semibold">
                  {!isGuest ? (
                    <input
                      type="checkbox"
                      aria-label="Seleccionar pÃ¡gina"
                      checked={idsVisibles.length > 0 && idsVisibles.every((id) => seleccionados.has(id))}
                      onChange={toggleSeleccionPagina}
                      className="h-4 w-4 rounded border-slate-500 bg-slate-900"
                    />
                  ) : null}
                </th>
                {['#', 'CÃ³digo', 'Producto', 'CategorÃ­a', 'Stock', 'Precio', 'Estado', 'Acciones'].map(
                  (titulo) => (
                    <th
                      key={titulo}
                      className="border-b border-slate-700/60 px-3 py-2.5 text-left font-semibold"
                    >
                      {titulo}
                    </th>
                  )
                )}
              </tr>
              <tr className="bg-slate-950/70">
                <th className="border-b border-slate-800/60 px-2 py-1.5" />
                <th className="border-b border-slate-800/60 px-2 py-1.5" />
                {(
                  [
                    ['codigo', 'filtrar cÃ³digo...'],
                    ['nombre', 'filtrar producto...'],
                    ['categoria', 'filtrar categorÃ­a...'],
                    ['stock', 'filtrar stock...'],
                    ['precio', 'filtrar precio...']
                  ] as Array<[ColumnaFiltro, string]>
                ).map(([columna, placeholder]) => (
                  <th key={columna} className="border-b border-slate-800/60 px-2 py-1.5">
                    <input
                      value={filtros[columna] || ''}
                      onChange={(event) => setFiltro(columna, event.target.value)}
                      placeholder={placeholder}
                      aria-label={placeholder}
                      className="w-full min-w-[80px] rounded-kaja border border-slate-700/60 bg-slate-900/80 px-2 py-1 text-xs text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-1 focus:ring-kaja-blue/40"
                    />
                  </th>
                ))}
                <th className="border-b border-slate-800/60 px-2 py-1.5">
                  <select
                    value={filtros.estado || ''}
                    onChange={(event) => setFiltro('estado', event.target.value)}
                    aria-label="Filtrar estado"
                    className="w-full rounded-kaja border border-slate-700/60 bg-slate-900/80 px-2 py-1 text-xs text-white focus:border-kaja-blue focus:outline-none"
                  >
                    <option value="">Estado</option>
                    <option value="Activo">Activo</option>
                    <option value="Inactivo">Inactivo</option>
                  </select>
                </th>
                <th className="border-b border-slate-800/60 px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {productosQuery.isLoading ? (
                /* SKELETON LOADING: placeholders con shimmer mientras carga el inventario */
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`skeleton-${i}`} className="border-b border-slate-800/60" aria-hidden="true">
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-4" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-8" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-20" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-12" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-16" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-16" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-16" /></td>
                  </tr>
                ))
              ) : productosQuery.isError ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-red-300">
                    {productosQuery.error instanceof Error
                      ? productosQuery.error.message
                      : 'No se pudo cargar el inventario'}
                  </td>
                </tr>
              ) : visibles.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    No hay productos registrados en esta categorÃ­a.
                  </td>
                </tr>
              ) : (
                visibles.map((producto, indice) => {
                  const activo = Number(producto.activo ?? 1) === 1;
                  const stock = toNumber(producto.stock);
                  const icono = producto.categoria_icono || inferCategoryIcon(producto.categoria);
                  const stockBajo = stock <= 5;
                  return (
                    <tr
                      key={producto.id ?? `${producto.codigo}-${indice}`}
                      className={`border-b border-slate-800/60 transition-colors hover:bg-slate-800/50 ${indice % 2 === 0 ? 'bg-slate-950/30' : 'bg-transparent'} ${!activo ? 'opacity-60' : ''}`}
                    >
                      <td className="px-3 py-2.5">
                        {!isGuest ? (
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar ${producto.nombre || 'producto'}`}
                            checked={seleccionados.has(Number(producto.id))}
                            onChange={() => toggleSeleccion(Number(producto.id))}
                            className="h-4 w-4 rounded border-slate-500 bg-slate-900"
                          />
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-slate-400 tabular-nums" title="Contador de productos (no es ID de base de datos)">
                        {(currentPage - 1) * PAGE_SIZE + indice + 1}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-200">
                        {producto.codigo || 'Sin cÃ³digo'}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <strong className="block truncate text-slate-100">
                            {producto.nombre || 'Sin nombre'}
                          </strong>
                          <small className="block truncate text-xs text-slate-500">
                            {producto.descripcion || 'Sin descripciÃ³n'}
                          </small>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-kaja-blue/10 text-xs text-kaja-blue"
                            aria-hidden="true"
                          >
                            {isFaClass(icono) ? (
                              <i className={icono} />
                            ) : (
                              <span>{String(icono || '')}</span>
                            )}
                          </span>
                          <span className="text-slate-200">{producto.categoria || 'General'}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                            stockBajo
                              ? 'bg-red-400/15 text-red-300 ring-1 ring-red-400/30'
                              : 'text-slate-100'
                          }`}
                        >
                          {stockBajo ? <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> : null}
                          {formatNumber(stock)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-kaja-yellow">
                        {formatMoney(producto.precio)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={activo ? 'green' : 'red'}>{activo ? 'Activo' : 'Inactivo'}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {!isGuest ? (
                            <button
                              type="button"
                              onClick={() => void abrirKardex(producto)}
                              className="inline-flex items-center gap-1 rounded-kaja border border-kaja-blue/40 bg-kaja-blue/10 px-2.5 py-1 text-xs font-semibold text-kaja-blue transition hover:bg-kaja-blue/20"
                              title="Ver movimientos de inventario"
                            >
                              <i className="fa-solid fa-clock-rotate-left" aria-hidden="true" /> Kardex
                            </button>
                          ) : null}
                          {puedeEditar ? (
                            <>
                              <button
                                type="button"
                                onClick={() => abrirEditar(producto)}
                                className="inline-flex items-center gap-1 rounded-kaja border border-slate-600/60 bg-slate-800/60 px-2.5 py-1 text-xs font-semibold text-slate-100 transition hover:border-kaja-blue/60 hover:bg-slate-700/60"
                              >
                                <i className="fa-solid fa-pen" aria-hidden="true" /> Editar
                              </button>
                              {puedeDesactivar ? (
                                <button
                                  type="button"
                                  onClick={() => void eliminarProducto(producto)}
                                  className="inline-flex items-center gap-1 rounded-kaja border border-red-400/40 bg-red-950/40 px-2.5 py-1 text-xs font-semibold text-red-300 transition hover:border-red-300/60 hover:bg-red-900/40"
                                >
                                  <i className={`fa-solid ${activo ? 'fa-ban' : 'fa-trash'}`} aria-hidden="true" />
                                  {activo ? 'Desactivar' : 'Eliminar'}
                                </button>
                              ) : null}
                            </>
                          ) : null}
                          {isGuest ? <span className="text-xs text-slate-600">Solo lectura</span> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINACIÃ“N */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            {formatNumber(filtrados.length)} de {formatNumber(productos.length)} productos Â·{' '}
            {pageCount} pÃ¡gina(s)
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setPage((actual) => Math.max(1, actual - 1))}
            >
              Anterior
            </Button>
            <span className="min-w-[110px] text-center text-xs font-semibold text-slate-300">
              PÃ¡gina {currentPage} de {pageCount}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={currentPage >= pageCount}
              onClick={() => setPage((actual) => Math.min(pageCount, actual + 1))}
            >
              Siguiente
            </Button>
          </div>
        </div>
      </div>

      {/* ZONA DE PELIGRO Ã¢â‚¬â€ COLAPSADA por defecto: solo una barra compacta
          (tÃ­tulo + contador + botÃ³n Mostrar/Ocultar). El contenido
          destructivo se pide con un clic, y el listado gana esas ~250 px. */}
      {!isGuest && puedeDesactivar ? (
        <Card className="border-red-400/40 bg-red-950/20">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex min-w-0 items-center gap-2 text-red-300">
              <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
              <h3 className="text-sm font-bold uppercase tracking-wide">Zona de peligro</h3>
            </span>
            {seleccionados.size > 0 ? (
              <span className="rounded-full border border-red-400/40 bg-red-950/60 px-2 py-0.5 text-[11px] font-bold text-red-200">
                {formatNumber(seleccionados.size)} seleccionado(s)
              </span>
            ) : (
              <span className="hidden text-[11px] text-red-300/70 sm:inline">
                Operaciones masivas sobre productos
              </span>
            )}
            <button
              type="button"
              onClick={() => setPeligroAbierto((abierto) => !abierto)}
              aria-expanded={peligroAbierto}
              aria-controls="zona-peligro"
              className="ml-auto inline-flex items-center gap-1.5 rounded-kaja border border-red-400/40 bg-red-950/50 px-3 py-1.5 text-xs font-bold text-red-200 transition hover:border-red-300 hover:bg-red-900/50"
            >
              <i
                className={`fa-solid ${peligroAbierto ? 'fa-chevron-up' : 'fa-chevron-down'}`}
                aria-hidden="true"
              />
              {peligroAbierto ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>

          {peligroAbierto ? (
            <div id="zona-peligro">
              {seleccionados.size > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-slate-300">
                    <b className="text-white">{formatNumber(seleccionados.size)}</b> seleccionado(s)
                  </span>
                  <Button variant="secondary" size="sm" onClick={() => void seleccionarTodosFiltrados()}>
                    Seleccionar todos los filtrados ({formatNumber(idsFiltrados.length)})
                  </Button>
                  <Button variant="secondary" size="sm" onClick={limpiarSeleccion}>
                    Quitar selecciÃ³n
                  </Button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>Selecciona productos con las casillas para operar en masa.</span>
                  <Button variant="secondary" size="sm" onClick={() => void seleccionarTodosFiltrados()}>
                    Seleccionar todos los filtrados ({formatNumber(idsFiltrados.length)})
                  </Button>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={seleccionados.size === 0 || procesandoMasa}
                  loading={procesandoMasa}
                  onClick={() => void eliminarMasivo({ definitivo: false })}
                >
                  <i className="fa-solid fa-ban" aria-hidden="true" /> Desactivar seleccionados
                </Button>
                {puedeEliminarTodo ? (
                  <>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={seleccionados.size === 0 || procesandoMasa}
                      loading={procesandoMasa}
                      onClick={() => void eliminarMasivo({ definitivo: true })}
                    >
                      <i className="fa-solid fa-trash" aria-hidden="true" /> Eliminar definitivamente seleccionados
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={productos.length === 0 || procesandoMasa}
                      loading={procesandoMasa}
                      onClick={() => void eliminarMasivo({ definitivo: true, todos: true })}
                    >
                      <i className="fa-solid fa-skull-crossbones" aria-hidden="true" /> Eliminar TODOS los productos
                    </Button>
                  </>
                ) : null}
              </div>
              <p className="mt-3 text-[11px] text-slate-500">
                Ã¢â‚¬Å“DesactivarÃ¢â‚¬Â conserva el historial de ventas. Ã¢â‚¬Å“Eliminar definitivamenteÃ¢â‚¬Â borra el producto; las facturas
                anteriores se conservan pero pierden el vÃ­nculo. Ã¢â‚¬Å“Eliminar TODOSÃ¢â‚¬Â requiere escribir <b>ELIMINAR</b> y solo
                administradores.
              </p>
            </div>
          ) : null}
        </Card>
      ) : null}
      </div>

      {/* MODAL PRODUCTO */}
      <Modal
        open={productoModalOpen}
        title={productoEditando ? 'Editar producto' : 'Nuevo producto'}
        onClose={cerrarProducto}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={cerrarProducto} disabled={guardando}>
              Cancelar
            </Button>
            <Button onClick={() => void guardarProducto()} loading={guardando}>
              Guardar
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
                    <Input
            label="Codigo"
            value={form.codigo}
            onChange={(event) => setForm((prev) => ({ ...prev, codigo: event.target.value }))}
            hint={!productoEditando ? 'Puedes editarlo. Si lo dejas vacio se genera automaticamente (debe ser unico).' : 'Debe ser unico en la empresa.'}
          />
          <Input
            label="Nombre"
            value={form.nombre}
            onChange={(event) => setForm((prev) => ({ ...prev, nombre: event.target.value }))}
            required
          />

          <div className="sm:col-span-1">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                CategorÃ­a
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({ ...prev, categoriaSel: '', categoriaManual: '' }))
                }
                className="text-[11px] font-semibold text-kaja-yellow hover:underline"
              >
                Quitar / General
              </button>
            </div>
            <select
              value={form.categoriaSel}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, categoriaSel: event.target.value }))
              }
              className="w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25"
            >
              <option value="">General (sin categorÃ­a)</option>
              {categorias
                .filter((categoria) => normalizar(categoria.nombre) !== 'general')
                .map((categoria) => (
                  <option key={categoria.id} value={categoria.id}>
                    {categoria.nombre}
                  </option>
                ))}
            </select>
          </div>

          <div className="sm:col-span-1">
            <Input
              label="Nueva categorÃ­a"
              value={form.categoriaManual}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, categoriaManual: event.target.value }))
              }
              placeholder="Agrupar o escribir categorÃ­a nueva..."
              hint="Tiene prioridad sobre el desplegable"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={form.activo}
              onChange={(event) => setForm((prev) => ({ ...prev, activo: event.target.checked }))}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-kaja-yellow"
            />
            Activo
          </label>

          {/* COMBO: agrupa productos; al vender descuenta inventario de componentes */}
          <label className="flex items-center gap-2 text-sm text-slate-200 sm:col-span-2">
            <input
              type="checkbox"
              checked={form.es_combo}
              onChange={(event) => setForm((prev) => ({ ...prev, es_combo: event.target.checked }))}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-kaja-yellow"
            />
            Es combo (agrupa otros productos; al vender se descuenta el inventario de cada componente)
          </label>

          {form.es_combo ? (
            <div className="sm:col-span-2 rounded-kaja border border-slate-700/60 bg-slate-950/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Componentes del combo</span>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, combo_items: [...prev.combo_items, { producto_id: 0, cantidad: 1 }] }))}
                  className="text-[11px] font-semibold text-kaja-blue hover:underline"
                >
                  + Agregar componente
                </button>
              </div>
              {form.combo_items.length === 0 ? (
                <p className="text-[11px] text-slate-500">Agrega al menos un componente (producto + cantidad).</p>
              ) : null}
              {form.combo_items.map((comp, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <select
                    value={comp.producto_id || ''}
                    onChange={(event) => setForm((prev) => ({
                      ...prev,
                      combo_items: prev.combo_items.map((c, i) => i === idx ? { ...c, producto_id: Number(event.target.value) || 0 } : c)
                    }))}
                    className="h-9 flex-1 rounded border border-slate-600/70 bg-slate-950/60 px-2 text-xs text-white"
                  >
                    <option value="">ComponenteÃ¢â‚¬Â¦</option>
                    {productos
                      .filter((p) => Number(p.activo ?? 1) === 1
                        && Number(p.id) !== (productoEditando?.id != null ? Number(productoEditando.id) : -1)
                        && Number(p.es_combo ?? 0) !== 1)
                      .map((p) => <option key={p.id} value={Number(p.id)}>{p.nombre}{p.codigo ? ` Â· ${p.codigo}` : ''}</option>)}
                  </select>
                  <input
                    type="number" min={1} step={1} value={comp.cantidad}
                    onChange={(event) => setForm((prev) => ({
                      ...prev,
                      combo_items: prev.combo_items.map((c, i) => i === idx ? { ...c, cantidad: Math.max(1, Math.trunc(Number(event.target.value) || 1)) } : c)
                    }))}
                    className="h-9 w-20 rounded border border-slate-600/70 bg-slate-950/60 px-2 text-center text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, combo_items: prev.combo_items.filter((_, i) => i !== idx) }))}
                    className="rounded px-2 text-slate-400 hover:text-red-300" aria-label="Quitar componente"
                  >
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <div className="sm:col-span-2">
            <Textarea
              label="DescripciÃ³n"
              rows={3}
              value={form.descripcion}
              onChange={(event) => setForm((prev) => ({ ...prev, descripcion: event.target.value }))}
            />
          </div>

          <Input
            label="Precio compra"
            type="number"
            min={0}
            step="0.01"
            value={form.precio_compra}
            onChange={(event) => setForm((prev) => ({ ...prev, precio_compra: event.target.value }))}
          />
          <Input
            label="Precio venta"
            type="number"
            min={0}
            step="0.01"
            value={form.precio}
            onChange={(event) => setForm((prev) => ({ ...prev, precio: event.target.value }))}
          />
          <Input
            label="Stock"
            type="number"
            min={0}
            step="1"
            value={form.stock}
            onChange={(event) => setForm((prev) => ({ ...prev, stock: event.target.value }))}
          />

          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Utilidad / Margen
            </span>
            <div
              className={`rounded-kaja border border-slate-700/70 bg-slate-950/60 px-3 py-2.5 text-sm font-bold ${
                utilidad.diferencia >= 0 ? 'text-emerald-300' : 'text-red-300'
              }`}
            >
              {formatMoney(utilidad.diferencia)} ({utilidad.porcentaje}%)
            </div>
          </div>

          <div className="sm:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Empresa
            </span>
            <div className="rounded-kaja border border-slate-700/70 bg-slate-950/40 px-3 py-2.5 text-sm text-slate-300">
              {empresaLabel}
            </div>
          </div>
        </div>
      </Modal>

      {/* MODAL CATEGORÃAS */}
      <Modal
        open={categoriasModalOpen}
        title="CategorÃ­as"
        onClose={() => setCategoriasModalOpen(false)}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setCategoriasModalOpen(false)}>
            Cerrar
          </Button>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-kaja border border-slate-700/70 bg-slate-950/50 p-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-kaja-blue/10 text-kaja-blue">
            <i className={inferCategoryIcon(nuevaCategoria)} aria-hidden="true" />
          </span>
          <input
            value={nuevaCategoria}
            onChange={(event) => setNuevaCategoria(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void crearCategoria();
              }
            }}
            maxLength={80}
            placeholder="Nueva categorÃ­a"
            className="h-9 min-w-[180px] flex-1 rounded-kaja border border-slate-600/70 bg-slate-900/70 px-3 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none"
          />
          <Button size="sm" loading={creandoCategoria} onClick={() => void crearCategoria()}>
            Agregar
          </Button>
        </div>

        <div className="overflow-hidden rounded-kaja border border-slate-700/70">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/95">
              <tr className="text-[11px] uppercase tracking-wide text-slate-300">
                <th className="px-3 py-2 text-left">Nombre</th>
                <th className="px-3 py-2 text-left">Productos</th>
                <th className="px-3 py-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {categorias.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-slate-400">
                    No se encontraron registros
                  </td>
                </tr>
              ) : (
                categorias.map((categoria) => {
                  const editando = categoriaEditandoId === categoria.id;
                  return (
                    <tr key={categoria.id} className="border-t border-slate-800/80 odd:bg-slate-950/40">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-kaja-blue/10 text-kaja-blue">
                            <i
                              className={
                                isFaClass(categoria.icono)
                                  ? String(categoria.icono)
                                  : inferCategoryIcon(categoria.nombre)
                              }
                              aria-hidden="true"
                            />
                          </span>
                          {editando ? (
                            <input
                              value={categoriaEditandoNombre}
                              onChange={(event) => setCategoriaEditandoNombre(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  void guardarCategoria();
                                }
                                if (event.key === 'Escape') setCategoriaEditandoId(null);
                              }}
                              autoFocus
                              className="h-8 flex-1 rounded border border-slate-600 bg-slate-900 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
                            />
                          ) : (
                            <span className="text-slate-100">{categoria.nombre}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {formatNumber(categoria.productos_count ?? categoria.productos ?? 0)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {editando ? (
                            <>
                              <Button size="sm" onClick={() => void guardarCategoria()}>
                                Guardar
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setCategoriaEditandoId(null)}
                              >
                                Cancelar
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setCategoriaEditandoId(categoria.id);
                                  setCategoriaEditandoNombre(categoria.nombre);
                                }}
                              >
                                Editar
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void desactivarCategoria(categoria)}
                              >
                                Desactivar
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-[11px] text-slate-500">
          <i className="fa-solid fa-circle-info mr-1" aria-hidden="true" />
          Las categorÃ­as desactivadas dejan de aparecer en el formulario, pero los productos
          conservan su agrupaciÃ³n histÃ³rica.
        </p>
      </Modal>

      {/* KARDEX / HISTORIAL DE MOVIMIENTOS */}
      <Modal
        open={Boolean(kardexProducto)}
        onClose={() => setKardexProducto(null)}
        title={`Kardex Â· ${kardexProducto?.nombre || ''}`}
        size="lg"
      >
        {kardexLoading ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : kardexData.length === 0 ? (
          <EmptyState title="Sin movimientos" description="Este producto aÃºn no registra entradas, salidas ni ventas." />
        ) : (
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur">
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-2 py-2">Fecha</th>
                  <th className="px-2 py-2">Tipo</th>
                  <th className="px-2 py-2 text-right">Cantidad</th>
                  <th className="px-2 py-2">Referencia</th>
                  <th className="px-2 py-2">Usuario</th>
                </tr>
              </thead>
              <tbody>
                {kardexData.map((movimiento) => (
                  <tr key={movimiento.id} className="border-t border-slate-800/70">
                    <td className="px-2 py-2 text-xs text-slate-300">{formatDateTime(movimiento.fecha_creacion)}</td>
                    <td className="px-2 py-2"><Badge tone={movimiento.tipo === 'VENTA' ? 'red' : movimiento.tipo === 'ANULACION_VENTA' ? 'gold' : 'green'}>{movimiento.tipo}</Badge></td>
                    <td className="px-2 py-2 text-right tabular-nums text-white">{movimiento.cantidad}</td>
                    <td className="px-2 py-2 text-xs text-slate-400">{movimiento.referencia || 'Ã¢â‚¬â€'}</td>
                    <td className="px-2 py-2 text-xs text-slate-400">{movimiento.usuario || 'Ã¢â‚¬â€'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {/* ESTADO VACÃO GENERAL */}
      {!productosQuery.isLoading && !productosQuery.isError && productos.length === 0 && !isGuest ? (
        <Card>
          <EmptyState
            title="TodavÃ­a no hay productos"
            description="Agrega tu primer producto o importa un archivo Excel con la plantilla."
          />
        </Card>
      ) : null}

      {/* Total del inventario para referencia rÃ¡pida */}
      {productos.length > 0 ? (
        <p className="text-center text-[11px] text-slate-600">
          {formatNumber(productos.length)} productos Â·{' '}
          {formatNumber(productos.reduce((suma, producto) => suma + toNumber(producto.stock), 0))}{' '}
          unidades en stock Â·{' '}
          {formatMoney(
            productos.reduce(
              (suma, producto) => suma + toNumber(producto.precio) * toNumber(producto.stock),
              0
            )
          )}{' '}
          en valor de venta
        </p>
      ) : null}
    </div>
  );
}


