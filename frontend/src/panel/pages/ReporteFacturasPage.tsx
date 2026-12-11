import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Venta } from '../../lib/types';
import { formatMoney } from '../../lib/format';
import { exportInvoiceCsv, invoiceNumber, printInvoice } from '../../lib/invoice';
import { useAuth } from '../store/auth';
import { Badge, Button, Modal, Spinner, useToast } from '../components/ui';
import { InvoiceTicket } from '../components/InvoiceTicket';
import { PrintFormatSelect } from '../components/PrintFormatSelect';
import { ReporteFacturas } from './ReporteFacturas';

/* =========================================================================
   REPORTE DE FACTURAS (seccion propia del menu izquierdo).
   El POS (`ventas`) queda para venta diaria, reporte del dia y cierres de
   caja; aqui vive la consulta historica por rango con filtros y paginacion
   EN EL SERVIDOR (ver ReporteFacturas.tsx).
   Acciones: ver (modal con ticket), anular y borrar definitivamente.
   ========================================================================= */
export function ReporteFacturasPage() {
  const { empresa, role, user, isGuest, isPrivileged, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  /* Mismos permisos que en el POS: ver con VENTA_VER; anular/borrar son
     exclusivos de ADMINISTRADOR y DESARROLLADOR (el backend los rechaza). */
  const rolUpper = String(role || '').toUpperCase();
  const puedeVer = !isGuest && (isPrivileged || can('VENTA_VER'));
  const esAdminFacturas = !isGuest && (isDeveloper || rolUpper === 'ADMINISTRADOR');

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  const [factura, setFactura] = useState<Partial<Venta> | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const refrescar = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }, [queryClient]);

  const cerrarModal = () => {
    setModalAbierto(false);
    setFactura(null);
  };

  const verFactura = async (id: number) => {
    setCargando(true);
    try {
      const venta = await api.ventas.obtener(id);
      setFactura(venta);
      setModalAbierto(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar la factura');
    } finally {
      setCargando(false);
    }
  };

  const anularFactura = async (id: number) => {
    if (!esAdminFacturas) {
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
    setOcupado(true);
    try {
      const respuesta = await api.ventas.anular(id);
      refrescar();
      if (factura?.id === id) setFactura(respuesta.data);
      toast.ok('Factura anulada y stock devuelto');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo anular la factura');
    } finally {
      setOcupado(false);
    }
  };

  /* Borrado FISICO irreversible, solo de facturas ya ANULADAS (el backend
     lo exige). Antes de llegar aqui, el boton "Borrar" solo se muestra en
     facturas con estado ANULADA. */
  const purgarFactura = async (id: number, numeroFactura: string) => {
    if (!esAdminFacturas) {
      toast.warn('Tu rol no tiene permiso para borrar facturas definitivamente');
      return;
    }
    if (
      !window.confirm(
        `¿Borrar definitivamente la factura ANULADA ${numeroFactura}?\n\nEsta acción NO se puede deshacer.`
      )
    ) {
      return;
    }
    setOcupado(true);
    try {
      const respuesta = await api.ventas.purgar(id);
      refrescar();
      if (factura?.id === id) cerrarModal();
      toast.ok(respuesta.mensaje || 'Factura borrada definitivamente');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo borrar la factura');
    } finally {
      setOcupado(false);
    }
  };

  const imprimir = (venta: Partial<Venta>) => {
    if (!printInvoice(venta, empresa, usuarioLabel, { documento: 'FACTURA' })) {
      toast.warn('El navegador bloqueó la ventana de impresión. Habilita las ventanas emergentes.');
    }
  };

  const exportarIndividual = (venta: Partial<Venta>) => {
    exportInvoiceCsv(venta);
    toast.ok('Factura exportada a Excel');
  };

  return (
    <div className="space-y-5">
      {/* CABECERA */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            {rolLabel} - {usuarioLabel}
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-white">Reporte de facturas</h1>
          <p className="text-sm text-slate-400">
            Consulta historica por rango - filtros, orden y paginacion resueltos en el servidor
          </p>
        </div>
        <span className="text-xs text-slate-500">
          {cargando ? (
            <>
              <Spinner className="mr-2 h-3.5 w-3.5 align-middle text-kaja-blue" /> Cargando factura...
            </>
          ) : null}
        </span>
      </div>

      {!isGuest && !puedeVer ? (
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          Tu rol no tiene permiso <b>VENTA_VER</b> para consultar facturas.
        </div>
      ) : null}

      <ReporteFacturas
        puedeVer={puedeVer}
        puedeAnular={esAdminFacturas}
        puedeEliminar={esAdminFacturas}
        empresaId={empresa?.id ?? null}
        onVer={(id) => void verFactura(id)}
        onAnular={(id) => void anularFactura(id)}
        onPurgar={(id, numeroFactura) => void purgarFactura(id, numeroFactura)}
      />

      {/* MODAL DE FACTURA (ver / imprimir / anular / borrar) */}
      <Modal
        open={modalAbierto && Boolean(factura)}
        title={factura ? `Factura ${invoiceNumber(factura)}` : 'Factura'}
        onClose={cerrarModal}
        size="lg"
        footer={
          factura ? (
            <>
              <PrintFormatSelect />
              <Button variant="secondary" onClick={() => imprimir(factura)}>
                <i className="fa-solid fa-print text-kaja-yellow" aria-hidden="true" /> Imprimir / PDF
              </Button>
              <Button variant="secondary" onClick={() => exportarIndividual(factura)}>
                <i className="fa-solid fa-file-excel text-emerald-300" aria-hidden="true" /> Exportar
              </Button>
              {factura.estado === 'EMITIDA' && esAdminFacturas && factura.id ? (
                <Button
                  variant="secondary"
                  loading={ocupado}
                  disabled={ocupado}
                  onClick={() => void anularFactura(factura.id!)}
                >
                  <i className="fa-solid fa-ban text-amber-300" aria-hidden="true" /> Anular
                </Button>
              ) : null}
              {factura.estado !== 'EMITIDA' && esAdminFacturas && factura.id ? (
                <Button
                  variant="danger"
                  loading={ocupado}
                  disabled={ocupado}
                  onClick={() => void purgarFactura(factura.id!, invoiceNumber(factura))}
                >
                  <i className="fa-solid fa-trash" aria-hidden="true" /> Borrar definitivo
                </Button>
              ) : null}
              <Button variant="ghost" onClick={cerrarModal}>
                Cerrar
              </Button>
            </>
          ) : null
        }
      >
        {factura ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-kaja border border-slate-700/60 bg-slate-950/50 px-4 py-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Total
                </div>
                <div className="text-2xl font-extrabold text-white">{formatMoney(factura.total)}</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={factura.estado === 'EMITIDA' ? 'green' : 'red'}>
                  {factura.estado || 'EMITIDA'}
                </Badge>
                <span className="text-xs text-slate-400">{factura.metodo_pago || 'EFECTIVO'}</span>
              </div>
            </div>
            <InvoiceTicket factura={factura} empresa={empresa} cajero={usuarioLabel} />
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-slate-400">
            <Spinner className="mr-2 h-4 w-4 align-middle text-kaja-blue" /> Cargando factura...
          </div>
        )}
      </Modal>
    </div>
  );
}
