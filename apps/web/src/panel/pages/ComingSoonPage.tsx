import { SECTION_META } from '../layout/Shell';
import type { Section } from '../layout/Shell';
import { Badge } from '../components/ui';

const DETALLES: Record<
  Exclude<Section, 'dashboard'>,
  { descripcion: string; puntos: string[]; permiso: string }
> = {
  ventas: {
    descripcion:
      'Punto de venta con carrito, IVA 19 %, metodos de pago, factura DIAN, impresion, anulacion y exportacion.',
    puntos: [
      'Busqueda de productos por codigo o nombre',
      'Calculo exacto de subtotal, IVA y total',
      'Factura con CUFE, resolucion y leyenda legal',
      'Anular devuelve el stock automaticamente'
    ],
    permiso: 'VENTA_CREAR / VENTA_VER / VENTA_ANULAR'
  },
  inventario: {
    descripcion:
      'CRUD de productos y categorias, filtros tipo Excel, importacion y exportacion, lector de codigo y control de stock.',
    puntos: [
      'Tabla con orden, busqueda y paginacion',
      'Importar Excel sin duplicar por codigo o nombre',
      'Desactivar conserva el historial de ventas',
      'Limite de productos en plan FREE'
    ],
    permiso: 'PRODUCTO_VER / PRODUCTO_CREAR / PRODUCTO_EDITAR'
  },
  turnos: {
    descripcion:
      'Rejilla semanal empleados x dias con drag & drop, paleta de turnos y guardado masivo. Requiere plan PRO.',
    puntos: [
      'Semana actual con navegacion anterior/siguiente',
      'Asignar y quitar turnos con click o arrastre',
      'Estados PROGRAMADO / EN_CURSO / CERRADO',
      'Bloqueo con codigo PLAN_REQUIERE_PRO'
    ],
    permiso: 'TURNO_GESTIONAR + plan PRO'
  },
  empresas: {
    descripcion:
      'Alta de empresas con su administrador, edicion, activacion y eliminacion con aislamiento por empresa.',
    puntos: [
      'Solo el desarrollador crea empresas nuevas',
      'Un administrador solo gestiona su empresa',
      'Credenciales del administrador al crear',
      'Plan, vencimiento y limite de usuarios'
    ],
    permiso: 'EMPRESA_VER / EMPRESA_CREAR'
  },
  usuarios: {
    descripcion:
      'Accesos del equipo con roles, estado, cambio de contrasena y respeto del limite del plan.',
    puntos: [
      'Crear, editar y desactivar usuarios',
      'Limite de usuarios en plan FREE',
      'Filtros por rol y estado',
      'Cambio de contrasena por administrador'
    ],
    permiso: 'USUARIO_VER / USUARIO_CREAR / USUARIO_EDITAR'
  },
  roles: {
    descripcion:
      'Permisos por perfil. Los roles son globales y solo el desarrollador puede editarlos.',
    puntos: [
      '21 permisos base del sistema',
      'ADMINISTRADOR y EDITOR tienen acceso general',
      'Solo DESARROLLADOR edita roles',
      'Cambios aplican a todos los clientes'
    ],
    permiso: 'USUARIO_VER / USUARIO_EDITAR'
  },
  developer: {
    descripcion:
      'Seccion del desarrollador: plan de cada empresa, vencimiento, limite de usuarios y auditoria.',
    puntos: [
      'Cambiar FREE / PRO por empresa',
      'Definir fecha de vencimiento',
      'Ajustar limite de usuarios',
      'Acceso total a la plataforma'
    ],
    permiso: 'Solo DESARROLLADOR / DEVELOPER'
  }
};

export function ComingSoonPage({ section }: { section: Exclude<Section, 'dashboard'> }) {
  const meta = SECTION_META[section];
  const detalle = DETALLES[section];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-kaja-blue">Modulo</span>
          <h1 className="mt-1 text-2xl font-semibold text-white">{meta.titulo}</h1>
          <p className="text-sm text-slate-400">{meta.subtitulo}</p>
        </div>
        <Badge tone="gold">
          <i className="fa-solid fa-screwdriver-wrench" aria-hidden="true" /> En migracion
        </Badge>
      </div>

      <div className="kaja-panel p-6">
        <h2 className="text-lg font-semibold text-white">Que hara esta seccion</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">{detalle.descripcion}</p>

        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {detalle.puntos.map((punto) => (
            <li key={punto} className="flex items-start gap-2 text-sm text-slate-300">
              <i className="fa-solid fa-circle-check mt-0.5 text-kaja-blue" aria-hidden="true" />
              <span>{punto}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5 rounded-kaja border border-slate-800/80 bg-slate-950/50 px-4 py-3">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Permisos que la controlan
          </span>
          <code className="text-xs text-kaja-yellow">{detalle.permiso}</code>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 rounded-kaja border border-kaja-yellow/30 bg-kaja-yellow/8 px-4 py-3 text-xs text-amber-100">
          <i className="fa-solid fa-circle-info" aria-hidden="true" />
          Esta pantalla se portara en una fase siguiente. La logica y los permisos ya estan definidos en
          el plan de migracion.
        </div>
      </div>
    </div>
  );
}
