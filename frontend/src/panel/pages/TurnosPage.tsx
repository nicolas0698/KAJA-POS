import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Turno } from '../../lib/types';
import {
  formatDate,
  lunesDe,
  semanaDesde,
  sumarDias,
  todayISO
} from '../../lib/format';
import { useAuth } from '../store/auth';
import { Badge, Button, Spinner, useToast } from '../components/ui';

/* =========================================================================
   TURNOS  -  paridad con la rejilla semanal del panel legacy
   (legacy panel/js/main.js:1334-1844).

   Conserva:
   - Gate del plan PRO y reacción a `PLAN_REQUIERE_PRO`.
   - Semana actual con navegación anterior/siguiente.
   - Filas = empleados activos; columnas = 7 días.
   - Paleta MANANA / TARDE / NOCHE / FINDE.
   - Asignar, cambiar y quitar con clic o arrastrar y soltar.
   - Guardado por celda y resumen del resultado.
   - Lista de turnos programados con estado y eliminación.
   ========================================================================= */

const TURNOS = [
  {
    codigo: 'MANANA',
    etiqueta: 'MAÑANA',
    horario: ['06:00', '14:00'],
    chip: 'border-amber-400/50 bg-amber-400/15 text-amber-200',
    pill: 'border-amber-400/50 bg-amber-400/15 text-amber-200'
  },
  {
    codigo: 'TARDE',
    etiqueta: 'TARDE',
    horario: ['14:00', '22:00'],
    chip: 'border-sky-400/50 bg-sky-400/15 text-sky-200',
    pill: 'border-sky-400/50 bg-sky-400/15 text-sky-200'
  },
  {
    codigo: 'NOCHE',
    etiqueta: 'NOCHE',
    horario: ['22:00', '06:00'],
    chip: 'border-indigo-400/50 bg-indigo-400/15 text-indigo-200',
    pill: 'border-indigo-400/50 bg-indigo-400/15 text-indigo-200'
  },
  {
    codigo: 'FINDE',
    etiqueta: 'FINDE',
    horario: ['08:00', '14:00'],
    chip: 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200',
    pill: 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200'
  },
  {
    codigo: 'DOMINICAL',
    etiqueta: 'DOMINICAL',
    horario: ['08:00', '14:00'],
    chip: 'border-rose-400/50 bg-rose-400/15 text-rose-200',
    pill: 'border-rose-400/50 bg-rose-400/15 text-rose-200'
  }
] as const;

const ESTADOS: Array<Turno['estado']> = ['PROGRAMADO', 'EN_CURSO', 'CERRADO'];

const WHATSAPP_PRO =
  'https://wa.me/573213775435?text=' +
  encodeURIComponent('Hola KAJA, quiero activar el plan PRO para mi empresa');

function infoTurno(nombre: string | null | undefined) {
  return TURNOS.find((turno) => turno.codigo === String(nombre || '').toUpperCase()) || null;
}

function claveTurno(usuarioId: number | string | null, fecha: string): string {
  return `${Number(usuarioId || 0)}|${String(fecha).slice(0, 10)}`;
}

function fechaCorta(fecha: string): string {
  return `${String(fecha).slice(8, 10)}/${String(fecha).slice(5, 7)}`;
}

function diaSemanaCorto(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00`);
  return ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'][d.getDay()] || '';
}

function hhmm(valor: string | null | undefined): string {
  return String(valor || '--:--').slice(0, 5);
}

export function TurnosPage() {
  const { empresa, role, user, isGuest, isPrivileged, isPro, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const puedeGestionar = !isGuest && (isPrivileged || can('TURNO_GESTIONAR'));

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  const hoy = useMemo(todayISO, []);
  const [semanaBase, setSemanaBase] = useState(hoy);
  const [selectedTurno, setSelectedTurno] = useState<string | null>(null);
  const [dragActivo, setDragActivo] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [guardandoKey, setGuardandoKey] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [resumen, setResumen] = useState<string | null>(null);
  const [planError, setPlanError] = useState(false);
  const [editandoTurno, setEditandoTurno] = useState<Turno | null>(null);
  const [editHoraInicio, setEditHoraInicio] = useState('');
  const [editHoraFin, setEditHoraFin] = useState('');
  const [editNotas, setEditNotas] = useState('');
  const [guardandoEdit, setGuardandoEdit] = useState(false);

  const dragRef = useRef<string | null>(null);

  const desde = useMemo(() => lunesDe(semanaBase), [semanaBase]);
  const fechas = useMemo(() => semanaDesde(desde), [desde]);
  const hasta = fechas[6];

  const habilitado = (isPro || isDeveloper) && puedeGestionar && !planError;

  const turnosQuery = useQuery({
    queryKey: ['turnos', desde, hasta],
    queryFn: () => api.turnos.listar(desde, hasta),
    enabled: habilitado,
    staleTime: 10_000,
    retry: 1
  });

  const empleadosQuery = useQuery({
    queryKey: ['turnos', 'empleados'],
    queryFn: api.turnos.empleados,
    enabled: habilitado,
    staleTime: 60_000,
    retry: 1
  });

  const empleados = empleadosQuery.data?.data || [];
  const turnosServidor = turnosQuery.data?.data || [];

  const turnosPorClave = useMemo(() => {
    const mapa = new Map<string, Turno>();
    turnosServidor.forEach((turno) => {
      mapa.set(claveTurno(turno.usuario_id, turno.fecha), turno);
    });
    return mapa;
  }, [turnosServidor]);

  const empleadosPorId = useMemo(() => {
    const mapa = new Map<number, string>();
    empleados.forEach((empleado) => {
      mapa.set(Number(empleado.id), empleado.nombre || empleado.usuario);
    });
    return mapa;
  }, [empleados]);

  const valorCelda = (usuarioId: number, fecha: string): string => {
    const clave = claveTurno(usuarioId, fecha);
    if (Object.prototype.hasOwnProperty.call(overrides, clave)) return overrides[clave];
    return turnosPorClave.get(clave)?.nombre || '';
  };

  /* Lista inferior: datos del servidor + cambios optimistas de la rejilla. */
  const turnosSemana = useMemo(() => {
    const mapa = new Map<string, Turno>();
    turnosServidor.forEach((turno) => {
      mapa.set(claveTurno(turno.usuario_id, turno.fecha), turno);
    });

    Object.entries(overrides).forEach(([clave, nombre]) => {
      const [usuarioTexto, fecha] = clave.split('|');
      const usuarioId = Number(usuarioTexto);
      if (!nombre) {
        mapa.delete(clave);
        return;
      }

      const info = infoTurno(nombre);
      const existente = mapa.get(clave);
      const horario = info?.horario || ['06:00', '14:00'];
      mapa.set(
        clave,
        existente
          ? { ...existente, nombre, hora_inicio: horario[0], hora_fin: horario[1] }
          : {
              id: -1,
              empresa_id: Number(empresa?.id || 0),
              nombre,
              fecha,
              hora_inicio: horario[0],
              hora_fin: horario[1],
              usuario_id: usuarioId,
              estado: 'PROGRAMADO'
            }
      );
    });

    return [...mapa.values()]
      .filter((turno) => Boolean(turno.nombre))
      .sort((a, b) => {
        const fa = String(a.fecha).slice(0, 10);
        const fb = String(b.fecha).slice(0, 10);
        if (fa < fb) return -1;
        if (fa > fb) return 1;
        return String(a.hora_inicio || '').localeCompare(String(b.hora_inicio || ''));
      });
  }, [turnosServidor, overrides, empresa?.id]);

  const porEstado = useMemo(() => {
    return turnosSemana.reduce<Record<string, number>>((acc, turno) => {
      const estado = String(turno.estado || 'PROGRAMADO').toUpperCase();
      acc[estado] = (acc[estado] || 0) + 1;
      return acc;
    }, {});
  }, [turnosSemana]);

  const resumenTexto =
    resumen ||
    `${empleados.length} empleado(s) - ${turnosSemana.length} turno(s) esta semana`;

  const resumenEstados = Object.entries(porEstado)
    .map(([estado, total]) => `${total} ${estado.toLowerCase()}`)
    .join(' - ');

  const moverSemana = (delta: number) => {
    setSemanaBase(sumarDias(desde, delta * 7));
    setSelectedTurno(null);
    setOverrides({});
    setResumen(null);
  };

  const irEstaSemana = () => {
    setSemanaBase(todayISO());
    setSelectedTurno(null);
    setOverrides({});
    setResumen(null);
  };

  const copiarSemanaAnterior = async () => {
    if (!habilitado) return;
    const anterior = sumarDias(desde, -7);
    const anteriorHasta = sumarDias(anterior, 6);
    try {
      const respuesta = await api.turnos.listar(anterior, anteriorHasta);
      const celdas = (respuesta.data || [])
        .filter((turno) => turno.nombre && turno.usuario_id)
        .map((turno) => ({
          usuario_id: Number(turno.usuario_id),
          fecha: sumarDias(String(turno.fecha).slice(0, 10), 7),
          turno: turno.nombre
        }));
      if (!celdas.length) {
        toast.warn('La semana anterior no tiene turnos para copiar.');
        return;
      }
      const guardado = await api.turnos.asignar({ desde, hasta, celdas });
      setResumen(
        `${guardado.creados} nuevo(s) - ${guardado.actualizados} actualizado(s) - ${guardado.eliminados} eliminado(s) (copiados)`
      );
      toast.ok(`${celdas.length} turno(s) copiados de la semana anterior`);
      await queryClient.invalidateQueries({ queryKey: ['turnos'] });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo copiar la semana anterior');
    }
  };

  const guardarCelda = async (usuarioId: number, fecha: string, turno: string) => {
    if (!puedeGestionar) {
      toast.warn('Tu rol no tiene permiso TURNO_GESTIONAR');
      return;
    }

    const clave = claveTurno(usuarioId, fecha);
    const actual = valorCelda(usuarioId, fecha);
    if (actual === turno) return;

    setOverrides((prev) => ({ ...prev, [clave]: turno }));
    setGuardandoKey(clave);

    try {
      const respuesta = await api.turnos.asignar({
        desde,
        hasta,
        celdas: [{ usuario_id: usuarioId, fecha, turno }]
      });

      setResumen(
        `${respuesta.creados} nuevo(s) - ${respuesta.actualizados} actualizado(s) - ${respuesta.eliminados} eliminado(s)`
      );
      toast.ok(turno ? `Turno ${turno} asignado` : 'Turno quitado');

      await queryClient.invalidateQueries({ queryKey: ['turnos'] });
      setOverrides((prev) => {
        const copia = { ...prev };
        delete copia[clave];
        return copia;
      });
    } catch (error) {
      setOverrides((prev) => {
        const copia = { ...prev };
        delete copia[clave];
        return copia;
      });
      if (error instanceof ApiError && error.codigo === 'PLAN_REQUIERE_PRO') {
        setPlanError(true);
      }
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el turno');
    } finally {
      setGuardandoKey(null);
    }
  };

  const manejarClickCelda = (usuarioId: number, fecha: string) => {
    if (!puedeGestionar) return;
    const actual = valorCelda(usuarioId, fecha);

    if (!selectedTurno) {
      if (!actual) {
        toast.warn('Primero elige un turno en la paleta');
        return;
      }
      void guardarCelda(usuarioId, fecha, '');
      return;
    }

    if (selectedTurno === actual) return;
    void guardarCelda(usuarioId, fecha, selectedTurno);
  };

  const iniciarArrastre = (turno: string) => {
    if (!puedeGestionar) return;
    dragRef.current = turno;
    setDragActivo(turno);
    setSelectedTurno(turno);
  };

  const terminarArrastre = () => {
    dragRef.current = null;
    setDragActivo(null);
    setDropKey(null);
  };

  const soltarEnCelda = (
    event: React.DragEvent<HTMLButtonElement>,
    usuarioId: number,
    fecha: string
  ) => {
    event.preventDefault();
    const turno = dragRef.current || event.dataTransfer.getData('text/plain') || '';
    terminarArrastre();
    if (!turno) return;

    const actual = valorCelda(usuarioId, fecha);
    if (turno === actual) return;
    void guardarCelda(usuarioId, fecha, turno);
  };

  const cambiarEstadoTurno = async (turno: Turno, estado: string) => {
    if (!puedeGestionar || turno.id <= 0) return;
    try {
      await api.turnos.cambiarEstado(turno.id, estado);
      await queryClient.invalidateQueries({ queryKey: ['turnos'] });
      toast.ok('Estado del turno actualizado');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el estado');
    }
  };

  const abrirEdicion = (turno: Turno) => {
    if (!puedeGestionar || turno.id <= 0) return;
    setEditandoTurno(turno);
    setEditHoraInicio(String(turno.hora_inicio || '').slice(0, 5));
    setEditHoraFin(String(turno.hora_fin || '').slice(0, 5));
    setEditNotas(String(turno.notas || ''));
  };

  const guardarEdicion = async () => {
    if (!editandoTurno) return;
    setGuardandoEdit(true);
    try {
      await api.turnos.actualizar(editandoTurno.id, {
        hora_inicio: editHoraInicio,
        hora_fin: editHoraFin,
        notas: editNotas
      });
      await queryClient.invalidateQueries({ queryKey: ['turnos'] });
      toast.ok('Turno actualizado');
      setEditandoTurno(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el turno');
    } finally {
      setGuardandoEdit(false);
    }
  };
  const eliminarTurno = async (turno: Turno) => {
    if (!puedeGestionar || turno.id <= 0) return;
    if (!window.confirm('Eliminar este turno de la programacion?')) return;
    try {
      await api.turnos.eliminar(turno.id);
      await queryClient.invalidateQueries({ queryKey: ['turnos'] });
      toast.ok('Turno eliminado');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar el turno');
    }
  };


  const cabecera = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          {rolLabel} - {usuarioLabel}
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Turnos</h1>
        <p className="text-sm text-slate-400">
          Elige un turno en la paleta y pulsa la celda del empleado y del día. Se guarda solo.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => moverSemana(-1)}
          title="Semana anterior"
          aria-label="Semana anterior"
        >
          <i className="fa-solid fa-chevron-left" aria-hidden="true" />
        </Button>
        <span className="rounded-full border border-slate-700/70 bg-slate-900/60 px-3 py-1.5 text-xs font-semibold text-slate-200">
          Semana {fechaCorta(desde)} - {fechaCorta(hasta)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => moverSemana(1)}
          title="Semana siguiente"
          aria-label="Semana siguiente"
        >
          <i className="fa-solid fa-chevron-right" aria-hidden="true" />
        </Button>
        <Button variant="secondary" size="sm" onClick={copiarSemanaAnterior} disabled={!habilitado}>
          <i className="fa-solid fa-copy mr-1" aria-hidden="true" /> Copiar anterior
        </Button>
        <Button variant="gold" size="sm" onClick={irEstaSemana}>
          Esta semana
        </Button>
      </div>
    </div>
  );

  if (!isPro && !isDeveloper) {
    return (
      <div className="space-y-5">
        {cabecera}
        <div className="kaja-panel px-6 py-10 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-kaja-yellow/40 bg-kaja-yellow/10 text-2xl text-kaja-yellow">
            <i className="fa-solid fa-crown" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-white">Turnos es una función del plan PRO</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-400">
            {planError
              ? 'El servidor indicó que la empresa no tiene el plan PRO activo (PLAN_REQUIERE_PRO).'
              : 'Programa a tu equipo por semanas, con horarios y estados, desde cualquier dispositivo.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Empresa: <b className="text-slate-300">{empresa?.nombre || 'Empresa activa'}</b> - Plan
            actual: <b className="text-slate-300">{empresa?.plan || 'FREE'}</b>
          </p>
          <a
            href={WHATSAPP_PRO}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-kaja bg-kaja-yellow px-5 text-sm font-bold text-kaja-bg transition hover:bg-kaja-yellow-strong"
          >
            <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Activar plan PRO
          </a>
        </div>
      </div>
    );
  }

  if (!puedeGestionar) {
    return (
      <div className="space-y-5">
        {cabecera}
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-6 text-center text-sm text-red-200">
          <i className="fa-solid fa-lock mr-2" aria-hidden="true" />
          Tu rol no tiene permiso <b>TURNO_GESTIONAR</b> para editar la programación.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {cabecera}

      {/* PALETA Y RESUMEN */}
      <div className="kaja-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Elige un turno
          </span>
          {TURNOS.map((turno) => {
            const seleccionado = selectedTurno === turno.codigo;
            return (
              <button
                key={turno.codigo}
                type="button"
                draggable
                aria-pressed={seleccionado}
                onDragStart={(event) => {
                  iniciarArrastre(turno.codigo);
                  event.dataTransfer.setData('text/plain', turno.codigo);
                  event.dataTransfer.effectAllowed = 'copy';
                }}
                onDragEnd={terminarArrastre}
                onClick={() =>
                  setSelectedTurno((actual) => (actual === turno.codigo ? null : turno.codigo))
                }
                className={`inline-flex cursor-grab items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition active:cursor-grabbing ${turno.chip} ${
                  seleccionado
                    ? 'ring-2 ring-kaja-yellow/80 ring-offset-2 ring-offset-slate-950'
                    : 'opacity-85 hover:opacity-100'
                } ${dragActivo === turno.codigo ? 'opacity-60' : ''}`}
              >
                <i className="fa-solid fa-grip-vertical" aria-hidden="true" />
                {turno.etiqueta}
                <span className="font-normal opacity-80">{turno.horario[0]}</span>
              </button>
            );
          })}
          {selectedTurno ? (
            <button
              type="button"
              onClick={() => setSelectedTurno(null)}
              className="text-[11px] font-semibold text-slate-400 underline hover:text-white"
            >
              Quitar selección
            </button>
          ) : null}
        </div>

        <Badge tone="slate">
          {turnosQuery.isLoading ? 'Cargando...' : resumenTexto}
        </Badge>
      </div>

      {/* REJILLA SEMANAL */}
      <div className="kaja-panel overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead className="bg-slate-900/95">
              <tr className="text-[11px] uppercase tracking-[0.12em] text-kaja-yellow/90">
                <th className="sticky left-0 z-20 min-w-[200px] border-b border-kaja-yellow/25 bg-slate-900 px-3 py-3 text-left font-semibold">
                  Empleado
                </th>
                {fechas.map((fecha) => {
                  const esHoy = fecha === hoy;
                  return (
                    <th
                      key={fecha}
                      className={`border-b border-kaja-yellow/25 px-2 py-3 text-center font-semibold ${
                        esHoy ? 'bg-kaja-blue/15 text-kaja-blue' : 'text-slate-200'
                      }`}
                    >
                      <span className="block">{diaSemanaCorto(fecha)}</span>
                      <strong className="block text-[12px]">{fechaCorta(fecha)}</strong>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {empleadosQuery.isLoading || turnosQuery.isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    <Spinner className="mr-2 h-4 w-4 align-middle text-kaja-blue" /> Cargando
                    empleados y turnos...
                  </td>
                </tr>
              ) : empleadosQuery.isError ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-red-300">
                    {empleadosQuery.error instanceof Error
                      ? empleadosQuery.error.message
                      : 'No se pudieron cargar los empleados'}
                  </td>
                </tr>
              ) : turnosQuery.isError ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-red-300">
                    {turnosQuery.error instanceof Error
                      ? turnosQuery.error.message
                      : 'No se pudieron cargar los turnos'}
                  </td>
                </tr>
              ) : empleados.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Esta empresa aún no tiene empleados. Crea usuarios desde la sección Usuarios.
                  </td>
                </tr>
              ) : (
                empleados.map((empleado) => (
                  <tr key={empleado.id} className="odd:bg-slate-950/40">
                    <td className="sticky left-0 z-10 border border-slate-800/80 bg-slate-950/95 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-kaja-blue/15 text-xs font-bold text-kaja-blue">
                          {String(empleado.nombre || empleado.usuario || '?')
                            .trim()
                            .charAt(0)
                            .toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <strong className="block truncate text-[12.5px] text-slate-100">
                            {empleado.nombre || empleado.usuario}
                          </strong>
                          <small className="block truncate text-[10px] uppercase tracking-wide text-slate-500">
                            {empleado.rol}
                          </small>
                        </span>
                      </div>
                    </td>

                    {fechas.map((fecha) => {
                      const clave = claveTurno(empleado.id, fecha);
                      const actual = valorCelda(Number(empleado.id), fecha);
                      const info = infoTurno(actual);
                      const guardando = guardandoKey === clave;
                      const esDrop = dropKey === clave;

                      return (
                        <td
                          key={fecha}
                          className={`border border-slate-800/80 p-1 ${
                            esDrop ? 'bg-kaja-blue/15' : ''
                          }`}
                        >
                          <button
                            type="button"
                            draggable={Boolean(actual)}
                            onDragStart={(event) => {
                              if (!actual) return;
                              iniciarArrastre(actual);
                              event.dataTransfer.setData('text/plain', actual);
                              event.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={terminarArrastre}
                            onDragOver={(event) => {
                              event.preventDefault();
                              setDropKey(clave);
                            }}
                            onDragLeave={() =>
                              setDropKey((actualKey) => (actualKey === clave ? null : actualKey))
                            }
                            onDrop={(event) => soltarEnCelda(event, Number(empleado.id), fecha)}
                            onClick={() => manejarClickCelda(Number(empleado.id), fecha)}
                            aria-label={
                              actual
                                ? `${empleado.nombre || empleado.usuario} ${fecha}: ${actual}`
                                : `Asignar turno a ${empleado.nombre || empleado.usuario} el ${fecha}`
                            }
                            className={`flex h-12 w-full items-center justify-center rounded-kaja border text-[10.5px] font-bold transition ${
                              actual
                                ? `cursor-grab active:cursor-grabbing ${info?.pill || 'border-slate-500/50 bg-slate-500/10 text-slate-200'}`
                                : 'cursor-pointer border-dashed border-slate-700/70 bg-slate-900/30 text-slate-600 hover:border-kaja-blue/60 hover:text-kaja-blue'
                            } ${guardando ? 'animate-pulse opacity-60' : ''} ${
                              selectedTurno && !actual ? 'ring-1 ring-inset ring-kaja-yellow/20' : ''
                            }`}
                          >
                            {guardando ? (
                              <Spinner className="h-3.5 w-3.5" />
                            ) : actual ? (
                              <span className="flex flex-col items-center leading-tight">
                                <span>{info?.etiqueta || actual}</span>
                                <span className="font-normal opacity-75">
                                  {info ? `${info.horario[0]} - ${info.horario[1]}` : ''}
                                </span>
                              </span>
                            ) : (
                              <span className="text-base">+</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        <i className="fa-solid fa-circle-info mr-1" aria-hidden="true" />
        Pulsa un turno de la paleta y luego la celda. También puedes arrastrar la etiqueta hasta la
        celda. Para quitar un turno, pulsa la celda sin ningún turno seleccionado.
      </p>

      {/* TURNOS PROGRAMADOS */}
      <section className="kaja-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <i className="fa-solid fa-calendar-check text-kaja-blue" aria-hidden="true" />
            Turnos programados
          </h2>
          <Badge tone="slate">
            {turnosSemana.length} turno(s){resumenEstados ? ` - ${resumenEstados}` : ''}
          </Badge>
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-700/70 bg-slate-950/30 shadow-sm">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead className="bg-slate-900/95">
              <tr className="text-[11px] uppercase tracking-wide text-slate-300">
                <th className="px-3 py-2 text-left font-bold">Fecha</th>
                <th className="px-3 py-2 text-left font-bold">Empleado</th>
                <th className="px-3 py-2 text-left font-bold">Turno</th>
                <th className="px-3 py-2 text-left font-bold">Horario</th>
                <th className="px-3 py-2 text-left font-bold">Estado</th>
                <th className="px-3 py-2 text-right font-bold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {turnosSemana.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No hay turnos programados en esta semana. Elige un turno en la paleta y pulsa
                    una celda para empezar.
                  </td>
                </tr>
              ) : (
                turnosSemana.map((turno) => {
                  const info = infoTurno(turno.nombre);
                  const nombreEmpleado =
                    empleadosPorId.get(Number(turno.usuario_id)) ||
                    turno.cajero ||
                    turno.cajero_usuario ||
                    'Sin asignar';
                  const fecha = String(turno.fecha).slice(0, 10);
                  return (
                    <tr
                      key={`${turno.usuario_id}-${fecha}-${turno.nombre}`}
                      className="border-t border-slate-800/80 odd:bg-slate-950/40"
                    >
                      <td className="px-3 py-2">
                        <strong className="text-slate-100">{formatDate(fecha)}</strong>{' '}
                        <small className="text-slate-500">{diaSemanaCorto(fecha)}</small>
                      </td>
                      <td className="px-3 py-2 text-slate-300">{nombreEmpleado}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            info?.pill || 'border-slate-500/50 bg-slate-500/10 text-slate-300'
                          }`}
                        >
                          {info?.etiqueta || turno.nombre}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[12px] text-slate-300">
                        {hhmm(turno.hora_inicio)} - {hhmm(turno.hora_fin)}
                      </td>
                      <td className="px-3 py-2">
                        {turno.id > 0 ? (
                          <select
                            value={turno.estado}
                            onChange={(event) =>
                              void cambiarEstadoTurno(turno, event.target.value)
                            }
                            aria-label={`Estado de ${nombreEmpleado} el ${fecha}`}
                            className="rounded border border-slate-600/70 bg-slate-950/70 px-2 py-1 text-[11px] font-semibold text-slate-100 focus:border-kaja-blue focus:outline-none"
                          >
                            {ESTADOS.map((estado) => (
                              <option key={estado} value={estado}>
                                {estado}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge tone="gold">Guardando...</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            disabled={turno.id <= 0}
                            onClick={() => abrirEdicion(turno)}
                            className="rounded border border-kaja-blue/50 bg-kaja-blue/10 px-2 py-1 text-[10px] font-bold text-kaja-blue hover:border-kaja-blue disabled:opacity-40"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={turno.id <= 0}
                            onClick={() => void eliminarTurno(turno)}
                            className="rounded border border-red-400/50 bg-red-950/50 px-2 py-1 text-[10px] font-bold text-red-200 hover:border-red-300 disabled:opacity-40"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
      {editandoTurno ? (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm' onClick={() => setEditandoTurno(null)}>
          <div className='kaja-panel w-full max-w-md p-6' onClick={(e) => e.stopPropagation()}>
            <div className='mb-4 flex items-center justify-between'>
              <h3 className='text-lg font-semibold text-white'>Editar turno</h3>
              <button type='button' onClick={() => setEditandoTurno(null)} className='grid h-9 w-9 place-items-center rounded-full text-slate-400 hover:bg-white/5 hover:text-white' aria-label='Cerrar'>
                <i className='fa-solid fa-xmark' aria-hidden='true' />
              </button>
            </div>
            <div className='space-y-4'>
              <label className='block'>
                <span className='mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80'>Hora inicio</span>
                <input type='time' value={editHoraInicio} onChange={(e) => setEditHoraInicio(e.target.value)} className='w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25' />
              </label>
              <label className='block'>
                <span className='mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80'>Hora fin</span>
                <input type='time' value={editHoraFin} onChange={(e) => setEditHoraFin(e.target.value)} className='w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25' />
              </label>
              <label className='block'>
                <span className='mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80'>Notas</span>
                <textarea value={editNotas} onChange={(e) => setEditNotas(e.target.value)} rows={3} className='w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none focus:ring-2 focus:ring-kaja-blue/25' />
              </label>
            </div>
            <div className='mt-6 flex gap-3'>
              <Button type='button' fullWidth loading={guardandoEdit} onClick={() => void guardarEdicion()}>Guardar cambios</Button>
              <button type='button' onClick={() => setEditandoTurno(null)} className='inline-flex h-11 items-center justify-center rounded-kaja border border-slate-600/70 px-4 text-sm font-semibold text-slate-200 hover:border-kaja-blue/60'>Cancelar</button>
            </div>
          </div>
        </div>
      ) : null}

        </div>
      </section>
    </div>
  );
}

