import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { RolSistema } from '../../lib/types';
import {
  GRUPOS_PERMISO,
  PERMISOS_KAJA,
  nombrePermiso
} from '../../lib/permisos';
import { useAuth } from '../store/auth';
import { Badge, Button, Input, Modal, Spinner, useToast } from '../components/ui';

/* =========================================================================
   ROLES  -  paridad con la sección `roles` del panel legacy
   (legacy panel/js/main.js:1961-1975 y 2059-2109 + backend rol.*).

   Reglas conservadas:
   - Los roles son globales de la plataforma.
   - Solo el desarrollador edita sus permisos; el resto consulta.
   - El backend acepta códigos canónicos o nombres legibles y rechaza
     tokens desconocidos (nunca adivina "ver" o "editar").
   ========================================================================= */

function permisosDeRol(rol: RolSistema): string[] {
  if (Array.isArray(rol.permisos)) return rol.permisos;
  if (typeof rol.permisos === 'string') {
    return String(rol.permisos)
      .split(',')
      .map((codigo) => codigo.trim())
      .filter(Boolean);
  }
  return [];
}

export function RolesPage() {
  const { user, role, isGuest, isPrivileged, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const puedeVer = !isGuest && (isPrivileged || can('USUARIO_VER'));

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: api.roles.listar,
    enabled: puedeVer,
    staleTime: 60_000,
    retry: 1
  });

  const roles = useMemo(() => {
    const lista = rolesQuery.data || [];
    return lista
      .filter((rol) => {
        const nombre = String(rol.nombre || '').toUpperCase();
        return isDeveloper || !['DESARROLLADOR', 'DEVELOPER'].includes(nombre);
      })
      .map((rol) => ({ ...rol, permisos: permisosDeRol(rol) }));
  }, [rolesQuery.data, isDeveloper]);

  /* ---------------------------------------------------------------------
     EDITOR DE PERMISOS
     --------------------------------------------------------------------- */
  const [editando, setEditando] = useState<RolSistema | null>(null);
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codigosConocidos = useMemo(
    () => new Set(PERMISOS_KAJA.map((permiso) => permiso.codigo)),
    []
  );

  const desconocidos = useMemo(
    () => seleccionados.filter((codigo) => !codigosConocidos.has(codigo)),
    [seleccionados, codigosConocidos]
  );

  const abrirEditor = (rol: RolSistema) => {
    setEditando(rol);
    setNombre(String(rol.nombre || ''));
    setDescripcion(String(rol.descripcion || ''));
    setSeleccionados(permisosDeRol(rol));
    setError(null);
  };

  const alternar = (codigo: string) => {
    setSeleccionados((prev) =>
      prev.includes(codigo) ? prev.filter((item) => item !== codigo) : [...prev, codigo]
    );
  };

  const alternarGrupo = (grupo: string) => {
    const codigos = PERMISOS_KAJA.filter((permiso) => permiso.grupo === grupo).map(
      (permiso) => permiso.codigo
    );
    const todos = codigos.every((codigo) => seleccionados.includes(codigo));
    setSeleccionados((prev) =>
      todos
        ? prev.filter((codigo) => !codigos.includes(codigo))
        : Array.from(new Set([...prev, ...codigos]))
    );
  };

  const guardar = async () => {
    if (!editando) return;
    if (!nombre.trim()) {
      setError('El nombre del rol es obligatorio.');
      return;
    }

    setGuardando(true);
    setError(null);
    try {
      await api.roles.actualizar(editando.id, {
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || null,
        permisos: seleccionados
      });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'roles'] });
      await queryClient.invalidateQueries({ queryKey: ['auth'] });
      setEditando(null);
      toast.ok('Rol actualizado');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No se pudo actualizar el rol');
    } finally {
      setGuardando(false);
    }
  };

  const cabecera = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          {rolLabel} - {usuarioLabel}
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Roles</h1>
        <p className="text-sm text-slate-400">
          Permisos por perfil{isDeveloper ? '' : ' - solo consulta'}
        </p>
      </div>
      <Badge tone="slate">{roles.length} rol(es)</Badge>
    </div>
  );

  if (!puedeVer) {
    return (
      <div className="space-y-5">
        {cabecera}
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-6 text-center text-sm text-red-200">
          <i className="fa-solid fa-lock mr-2" aria-hidden="true" />
          Tu rol no tiene permiso <b>USUARIO_VER</b> para consultar los roles.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {cabecera}

      <section className="kaja-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Perfiles del sistema</h2>
          <span className="text-[11px] text-slate-500">
            {isDeveloper
              ? 'Puedes editar los permisos de cualquier rol.'
              : 'Solo el desarrollador puede modificar los permisos.'}
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {rolesQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-400">
              <Spinner className="h-4 w-4 text-kaja-blue" /> Cargando roles...
            </div>
          ) : rolesQuery.isError ? (
            <p className="py-6 text-center text-sm text-red-300">
              {rolesQuery.error instanceof Error
                ? rolesQuery.error.message
                : 'No se pudieron cargar los roles'}
            </p>
          ) : roles.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No hay roles disponibles.
            </p>
          ) : (
            roles.map((rol) => (
              <article
                key={rol.id}
                className="rounded-kaja border border-slate-700/70 bg-slate-950/40 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-white">{rol.nombre}</strong>
                      <Badge tone={Number(rol.activo ?? 1) === 1 ? 'green' : 'red'}>
                        {Number(rol.activo ?? 1) === 1 ? 'Activo' : 'Inactivo'}
                      </Badge>
                      <Badge tone="slate">
                        {rol.permisos.length} permiso(s)
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {rol.descripcion || 'Sin descripción'}
                    </p>
                  </div>

                  {isDeveloper ? (
                    <Button variant="secondary" size="sm" onClick={() => abrirEditor(rol)}>
                      <i className="fa-solid fa-pen" aria-hidden="true" /> Editar
                    </Button>
                  ) : (
                    <span className="rounded-full border border-slate-500/40 bg-slate-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">
                      Solo lectura
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {rol.permisos.length === 0 ? (
                    <span className="text-[11px] text-slate-500">Sin permisos</span>
                  ) : (
                    rol.permisos.map((codigo) => (
                      <span
                        key={codigo}
                        title={nombrePermiso(codigo)}
                        className="inline-flex rounded border border-kaja-blue/30 bg-kaja-blue/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-kaja-blue"
                      >
                        {codigo}
                      </span>
                    ))
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      {/* MODAL EDITOR DE PERMISOS */}
      <Modal
        open={Boolean(editando)}
        title={`Editar rol: ${editando?.nombre || ''}`}
        onClose={() => setEditando(null)}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button loading={guardando} onClick={() => void guardar()}>
              Guardar rol
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nombre del rol"
              value={nombre}
              onChange={(event) => setNombre(event.target.value)}
              hint="Cambiar el nombre de un rol del sistema puede afectar a los usuarios."
            />
            <Input
              label="Descripción"
              value={descripcion}
              onChange={(event) => setDescripcion(event.target.value)}
              placeholder="Para qué sirve este rol"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">
              Permisos del rol
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSeleccionados(PERMISOS_KAJA.map((permiso) => permiso.codigo))}
                className="text-[11px] font-semibold text-kaja-blue underline hover:text-white"
              >
                Seleccionar todos
              </button>
              <button
                type="button"
                onClick={() => setSeleccionados([])}
                className="text-[11px] font-semibold text-slate-400 underline hover:text-white"
              >
                Quitar todos
              </button>
            </div>
          </div>

          <div className="max-h-[45vh] space-y-3 overflow-y-auto rounded-kaja border border-slate-700/70 bg-slate-950/50 p-3">
            {GRUPOS_PERMISO.map((grupo) => {
              const permisos = PERMISOS_KAJA.filter((permiso) => permiso.grupo === grupo);
              const seleccionadosGrupo = permisos.filter((permiso) =>
                seleccionados.includes(permiso.codigo)
              ).length;

              return (
                <fieldset key={grupo} className="rounded-kaja border border-slate-700/60 p-2.5">
                  <legend className="flex items-center gap-2 px-1">
                    <button
                      type="button"
                      onClick={() => alternarGrupo(grupo)}
                      className="text-[11px] font-bold uppercase tracking-wide text-kaja-yellow hover:text-white"
                    >
                      {grupo} ({seleccionadosGrupo}/{permisos.length})
                    </button>
                  </legend>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {permisos.map((permiso) => (
                      <label
                        key={permiso.codigo}
                        className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 text-xs text-slate-300 hover:bg-white/5"
                      >
                        <input
                          type="checkbox"
                          checked={seleccionados.includes(permiso.codigo)}
                          onChange={() => alternar(permiso.codigo)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-500 bg-slate-950 text-kaja-blue focus:ring-kaja-blue"
                        />
                        <span>
                          <b className="block font-mono text-[10px] text-slate-400">
                            {permiso.codigo}
                          </b>
                          {permiso.nombre}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>

          {desconocidos.length ? (
            <div className="rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 px-3 py-2 text-[11px] text-amber-100">
              <b>Permisos fuera del catálogo:</b> {desconocidos.join(', ')}. Se conservarán si
              guardas; verifica que existan en la base de datos.
            </div>
          ) : null}

          {error ? (
            <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
