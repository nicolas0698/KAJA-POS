import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Empresa } from '../../lib/types';
import { formatDate, formatDateTime } from '../../lib/format';
import { useAuth } from '../store/auth';
import type { Section } from '../layout/Shell';
import {
  Badge,
  Button,
  Input,
  PasswordInput,
  Select,
  Spinner,
  useToast
} from '../components/ui';

/* =========================================================================
   DESARROLLADOR WEB  -  paridad con la sección `developer` del panel legacy
   (legacy panel/js/main.js:3686-3808).

   Solo DESARROLLADOR/DEVELOPER:
   - Cambia plan FREE/PRO, vencimiento y límite de usuarios de una empresa.
   - Crea accesos con rol de plataforma (el backend valida el rol).
   - Comprueba el puente KAJA APP (`GET /app/status`).
   - Accesos rápidos al resto de secciones.
   La auditoría de negocio se escribe en el servidor (LOGIN, USUARIO_CREADO,
   PLAN_ACTUALIZADO); aquí se muestra la bitácora de cambios de esta sesión.
   ========================================================================= */

const WHATSAPP_PRO =
  'https://wa.me/573213775435?text=' +
  encodeURIComponent('Hola KAJA, quiero activar el plan PRO para mi empresa');

const ROLES_ACCESO = ['DESARROLLADOR', 'EDITOR', 'ADMINISTRADOR', 'CAJERO', 'INVENTARIO'] as const;

const MODULOS_EMPRESA: Array<{ key: string; label: string }> = [
  { key: 'dashboard', label: 'Dashboard / Reportes' },
  { key: 'ventas', label: 'Ventas (POS)' },
  { key: 'reporte_facturas', label: 'Reporte de facturas' },
  { key: 'mesas', label: 'Mesas / Preventa' },
  { key: 'inventario', label: 'Inventario' },
  { key: 'ajuste_inventario', label: 'Ajuste de inventario' },
  { key: 'compras', label: 'Factura de compra' },
  { key: 'turnos', label: 'Turnos' },
  { key: 'cierres_caja', label: 'Cierres de caja' },
  { key: 'usuarios', label: 'Usuarios' },
  { key: 'roles', label: 'Roles' },
  { key: 'exportaciones', label: 'Exportaciones' }
];

const MODULOS_TODOS: Record<string, boolean> = Object.fromEntries(MODULOS_EMPRESA.map((m) => [m.key, true]));

interface AccesoForm {
  nombre: string;
  usuario: string;
  password: string;
  rol: string;
  empresaId: string;
}

interface EventoSesion {
  id: number;
  hora: string;
  texto: string;
}

let eventoSeq = 0;

export function DeveloperPage({ onNavigate }: { onNavigate: (section: Section) => void }) {
  const { empresa: empresaActual, user, role, isGuest, isDeveloper, patchEmpresa, simulatePro } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  const empresasQuery = useQuery({
    queryKey: ['admin', 'empresas'],
    queryFn: api.empresas.listar,
    enabled: isDeveloper,
    staleTime: 30_000,
    retry: 1
  });

  const empresas = empresasQuery.data || [];
  const miEmpresaId = empresaActual?.id != null ? Number(empresaActual.id) : null;

  const [empresaId, setEmpresaId] = useState<number | null>(miEmpresaId);

  useEffect(() => {
    if (empresaId !== null) return;
    const inicial = miEmpresaId ?? (empresas[0]?.id != null ? Number(empresas[0].id) : null);
    if (inicial !== null) setEmpresaId(inicial);
  }, [empresaId, miEmpresaId, empresas]);

  const seleccionada: Empresa | null = useMemo(() => {
    if (empresaId === null) return null;
    return empresas.find((empresa) => Number(empresa.id) === Number(empresaId)) || null;
  }, [empresas, empresaId]);

  /* ---------------------------------------------------------------------
     PLAN DE LA EMPRESA
     --------------------------------------------------------------------- */
  const [plan, setPlan] = useState<'FREE' | 'PRO'>('FREE');
  const [planVence, setPlanVence] = useState('');
  const [limite, setLimite] = useState('3');
  const [modulos, setModulos] = useState<Record<string, boolean>>({ ...MODULOS_TODOS });
  const [guardandoPlan, setGuardandoPlan] = useState(false);
  const [errorPlan, setErrorPlan] = useState<string | null>(null);
  const [historial, setHistorial] = useState<EventoSesion[]>([]);

  useEffect(() => {
    if (!seleccionada) return;
    setPlan(String(seleccionada.plan || 'FREE').toUpperCase() === 'PRO' ? 'PRO' : 'FREE');
    setPlanVence(seleccionada.plan_vence ? String(seleccionada.plan_vence).slice(0, 10) : '');
    setLimite(String(seleccionada.limite_usuarios ?? 3));
    const mods = (seleccionada as any).modulos;
    if (mods && typeof mods === 'object' && !Array.isArray(mods)) {
      setModulos({ ...MODULOS_TODOS, ...mods });
    } else if (Array.isArray(mods)) {
      const next: Record<string, boolean> = {};
      for (const m of MODULOS_EMPRESA) next[m.key] = mods.includes(m.key);
      setModulos(next);
    } else {
      setModulos({ ...MODULOS_TODOS });
    }
    setErrorPlan(null);
  }, [seleccionada]);

  const registrarEvento = (texto: string) => {
    setHistorial((prev) =>
      [
        { id: ++eventoSeq, hora: formatDateTime(new Date().toISOString()), texto },
        ...prev
      ].slice(0, 12)
    );
  };

  const guardarPlan = async () => {
    if (!seleccionada) {
      setErrorPlan('Selecciona una empresa.');
      return;
    }

    const limiteNumero = Math.max(1, Math.trunc(Number(limite || 1)));
    setGuardandoPlan(true);
    setErrorPlan(null);
    try {
      await api.empresas.actualizar(seleccionada.id, {
        nombre: seleccionada.nombre,
        nit: seleccionada.nit,
        plan,
        plan_vence: planVence,
        limite_usuarios: limiteNumero,
        modulos
      });

      if (miEmpresaId !== null && Number(seleccionada.id) === miEmpresaId) {
        patchEmpresa({
          plan,
          plan_vence: planVence || null,
          limite_usuarios: limiteNumero,
          modulos: modulos as any
        } as any);
      }

      await queryClient.invalidateQueries({ queryKey: ['admin', 'empresas'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'usuarios-activos'] });
      registrarEvento(
        `Plan de ${seleccionada.nombre} -> ${plan}${
          planVence ? ` - vence ${planVence}` : ''
        } - límite ${limiteNumero} - módulos actualizados`
      );
      toast.ok(`Configuración de empresa actualizada (${plan})`);
    } catch (error) {
      setErrorPlan(error instanceof Error ? error.message : 'No se pudo guardar la configuración');
    } finally {
      setGuardandoPlan(false);
    }
  };

  /* ---------------------------------------------------------------------
     CREAR ACCESO DE PLATAFORMA
     --------------------------------------------------------------------- */
  const [acceso, setAcceso] = useState<AccesoForm>(() => ({
    nombre: '',
    usuario: '',
    password: '',
    rol: 'DESARROLLADOR',
    empresaId: miEmpresaId ? String(miEmpresaId) : ''
  }));
  const [creandoAcceso, setCreandoAcceso] = useState(false);
  const [errorAcceso, setErrorAcceso] = useState<string | null>(null);

  useEffect(() => {
    setAcceso((prev) =>
      prev.empresaId || empresaId === null ? prev : { ...prev, empresaId: String(empresaId) }
    );
  }, [empresaId]);

  const crearAcceso = async () => {
    setErrorAcceso(null);
    if (!acceso.nombre.trim() || !acceso.usuario.trim()) {
      setErrorAcceso('Nombre y usuario son obligatorios.');
      return;
    }
    if (!acceso.empresaId) {
      setErrorAcceso('Selecciona la empresa del nuevo acceso.');
      return;
    }
    if (acceso.password.length < 8) {
      setErrorAcceso('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    setCreandoAcceso(true);
    try {
      await api.usuarios.crear({
        nombre: acceso.nombre.trim(),
        usuario: acceso.usuario.trim(),
        password: acceso.password,
        rol: acceso.rol,
        empresa_id: Number(acceso.empresaId)
      });

      await queryClient.invalidateQueries({ queryKey: ['admin', 'usuarios'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'usuarios-activos'] });
      registrarEvento(`Acceso creado: ${acceso.usuario.trim()} (${acceso.rol})`);
      toast.ok(`ACCESO CREADO: ${acceso.usuario.trim()} (${acceso.rol})`);
      setAcceso((prev) => ({
        ...prev,
        nombre: '',
        usuario: '',
        password: ''
      }));
    } catch (error) {
      setErrorAcceso(error instanceof Error ? error.message : 'No se pudo crear el acceso');
    } finally {
      setCreandoAcceso(false);
    }
  };

  /* ---------------------------------------------------------------------
     PUENTE KAJA APP
     --------------------------------------------------------------------- */
  const appQuery = useQuery({
    queryKey: ['admin', 'app-status'],
    queryFn: api.app.status,
    enabled: isDeveloper,
    staleTime: 0,
    retry: 0
  });

  const estadoApp = useMemo(() => {
    if (appQuery.isLoading) return 'VERIFICANDO...';
    if (appQuery.isError) return 'SIN CONEXIÓN';
    const estado = (appQuery.data as { estado?: unknown } | undefined)?.estado;
    return String(estado || 'LISTO').toUpperCase();
  }, [appQuery.isLoading, appQuery.isError, appQuery.data]);

  const probarConexion = async () => {
    const resultado = await appQuery.refetch();
    if (resultado.isError) {
      toast.error('No se pudo conectar al puente KAJA APP');
      return;
    }
    const estado = (resultado.data as { estado?: unknown } | undefined)?.estado;
    toast.ok(`KAJA APP: ${String(estado || 'OK')}`);
  };

  const cabecera = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          {rolLabel} - {usuarioLabel}
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Desarrollador web</h1>
        <p className="text-sm text-slate-400">
          Acceso total: plan de la empresa, accesos de plataforma y conexión KAJA APP
        </p>
      </div>
      <Badge tone="gold">ROL: {rolLabel}</Badge>
    </div>
  );

  if (!isDeveloper) {
    return (
      <div className="space-y-5">
        {cabecera}
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-6 text-center text-sm text-red-200">
          <i className="fa-solid fa-lock mr-2" aria-hidden="true" />
          Acceso restringido a desarrolladores.
        </div>
      </div>
    );
  }

  const limites = (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      {/* PLAN */}
      <section className="kaja-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <i className="fa-solid fa-gem text-kaja-yellow" aria-hidden="true" /> Plan de la empresa
          </h2>
          <Badge tone={plan === 'PRO' ? 'gold' : 'slate'}>{plan}</Badge>
        </div>

        {empresasQuery.isLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
            <Spinner className="h-4 w-4 text-kaja-blue" /> Cargando empresas...
          </div>
        ) : empresas.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            No hay empresas para configurar. Crea una en la sección Empresas.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            <Select
              label="Empresa"
              value={empresaId ?? ''}
              onChange={(event) => setEmpresaId(event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">Selecciona una empresa</option>
              {empresas.map((empresa) => (
                <option key={empresa.id} value={empresa.id}>
                  {empresa.nombre} - {empresa.nit}
                </option>
              ))}
            </Select>

            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                label="Plan"
                value={plan}
                onChange={(event) => setPlan(event.target.value === 'PRO' ? 'PRO' : 'FREE')}
              >
                <option value="FREE">FREE</option>
                <option value="PRO">PRO</option>
              </Select>
              <Input
                label="Vence (opcional)"
                type="date"
                value={planVence}
                onChange={(event) => setPlanVence(event.target.value)}
              />
              <Input
                label="Límite de usuarios"
                type="number"
                min={1}
                max={999}
                value={limite}
                onChange={(event) => setLimite(event.target.value)}
              />
            </div>

            <div className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-300">Módulos habilitados (por empresa)</p>
                  <p className="text-[11px] text-slate-500">Elige a que modulos tendra acceso esta empresa. El admin/cajeros solo veran estos modulos.</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="text-[11px] font-semibold text-kaja-blue hover:underline" onClick={() => setModulos({ ...MODULOS_TODOS })}>Todos</button>
                  <button type="button" className="text-[11px] font-semibold text-slate-400 hover:underline" onClick={() => setModulos(Object.fromEntries(MODULOS_EMPRESA.map(m => [m.key, false])))}>Ninguno</button>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {MODULOS_EMPRESA.map((m) => (
                  <label key={m.key} className="flex items-center gap-2 rounded border border-slate-700/50 bg-slate-900/40 px-2 py-1.5 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(modulos[m.key])}
                      onChange={(e) => setModulos((prev) => ({ ...prev, [m.key]: e.target.checked }))}
                      className="h-4 w-4 rounded border-slate-500 bg-slate-950 text-kaja-blue focus:ring-kaja-blue"
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button loading={guardandoPlan} onClick={() => void guardarPlan()}>
                Guardar configuración
              </Button>
              <Button
                variant="gold"
                size="sm"
                onClick={() => {
                  if (seleccionada) {
                    simulatePro(seleccionada);
                    registrarEvento(`Modo PRO activado con ${seleccionada.nombre}`);
                    toast.ok('Modo PRO activado. Ahora puedes probar Turnos y otras funciones PRO.');
                  }
                }}
                disabled={!seleccionada}
              >
                <i className="fa-solid fa-crown" aria-hidden="true" /> Probar como PRO
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  simulatePro(null);
                  registrarEvento('Modo desarrollador restaurado');
                  toast.info('Modo desarrollador restaurado.');
                }}
              >
                <i className="fa-solid fa-code" aria-hidden="true" /> Restaurar dev
              </Button>
              <a
                href={WHATSAPP_PRO}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 px-4 text-sm font-semibold text-kaja-yellow transition hover:bg-kaja-yellow/20"
              >
                <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Enviar enlace PRO
              </a>
            </div>

            {seleccionada ? (
              <p className="text-[11px] text-slate-500">
                Plan actual: <b className="text-slate-300">{seleccionada.plan || 'FREE'}</b> - Vence:{' '}
                <b className="text-slate-300">
                  {seleccionada.plan_vence ? formatDate(seleccionada.plan_vence) : 'sin límite'}
                </b>{' '}
                - En FREE el límite real del entorno es 3 usuarios.
              </p>
            ) : null}

            {errorPlan ? (
              <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
                {errorPlan}
              </p>
            ) : null}
          </div>
        )}
      </section>

      {/* CONEXIÓN KAJA APP + ACCESOS RÁPIDOS */}
      <div className="space-y-4">
        <section className="kaja-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <i className="fa-solid fa-link text-kaja-blue" aria-hidden="true" /> Conexión KAJA APP
            </h2>
            <Badge tone={appQuery.isError ? 'red' : 'green'}>{estadoApp}</Badge>
          </div>
          <pre className="mt-3 max-h-40 overflow-auto rounded-kaja border border-slate-700/70 bg-slate-950/70 p-3 text-[11px] leading-relaxed text-slate-300">
            {appQuery.isLoading
              ? 'Consultando /app/status...'
              : appQuery.isError
                ? String(appQuery.error instanceof Error ? appQuery.error.message : 'Sin conexión')
                : JSON.stringify(appQuery.data, null, 2)}
          </pre>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            loading={appQuery.isFetching}
            onClick={() => void probarConexion()}
          >
            <i className="fa-solid fa-plug" aria-hidden="true" /> Probar conexión
          </Button>
        </section>

        <section className="kaja-panel p-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <i className="fa-solid fa-bolt text-kaja-yellow" aria-hidden="true" /> Accesos rápidos
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(
              [
                ['empresas', 'fa-building', 'Empresas'],
                ['usuarios', 'fa-users', 'Usuarios'],
                ['roles', 'fa-user-shield', 'Roles'],
                ['inventario', 'fa-boxes-stacked', 'Inventario'],
                ['ventas', 'fa-cash-register', 'Ventas'],
                ['turnos', 'fa-calendar-days', 'Turnos']
              ] as Array<[Section, string, string]>
            ).map(([destino, icono, texto]) => (
              <button
                key={destino}
                type="button"
                onClick={() => onNavigate(destino)}
                className="flex items-center gap-2 rounded-kaja border border-slate-700/70 bg-slate-950/50 px-3 py-2 text-left text-xs font-semibold text-slate-200 transition hover:border-kaja-blue/60 hover:text-white"
              >
                <i className={`fa-solid ${icono} w-4 text-center text-kaja-blue`} aria-hidden="true" />
                {texto}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {cabecera}
      {limites}

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        {/* CREAR ACCESO */}
        <section className="kaja-panel p-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <i className="fa-solid fa-user-shield text-kaja-blue" aria-hidden="true" /> Crear acceso de
            plataforma
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">
            El backend solo permite asignar roles de plataforma a un desarrollador.
          </p>

          <div className="mt-3 space-y-3">
            <Select
              label="Empresa"
              value={acceso.empresaId}
              onChange={(event) =>
                setAcceso((prev) => ({ ...prev, empresaId: event.target.value }))
              }
            >
              <option value="">Selecciona una empresa</option>
              {empresas.map((empresa) => (
                <option key={empresa.id} value={empresa.id}>
                  {empresa.nombre} - {empresa.nit}
                </option>
              ))}
            </Select>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Nombre completo"
                placeholder="Nombre y apellido"
                value={acceso.nombre}
                onChange={(event) =>
                  setAcceso((prev) => ({ ...prev, nombre: event.target.value }))
                }
              />
              <Input
                label="Usuario"
                placeholder="usuario.dev"
                autoComplete="off"
                value={acceso.usuario}
                onChange={(event) =>
                  setAcceso((prev) => ({ ...prev, usuario: event.target.value }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <PasswordInput
                label="Contraseña (mínimo 8 caracteres)"
                placeholder="Mínimo 8 caracteres"
                autoComplete="new-password"
                value={acceso.password}
                onChange={(event) =>
                  setAcceso((prev) => ({ ...prev, password: event.target.value }))
                }
              />
              <Select
                label="Rol"
                value={acceso.rol}
                onChange={(event) => setAcceso((prev) => ({ ...prev, rol: event.target.value }))}
              >
                {ROLES_ACCESO.map((rol) => (
                  <option key={rol} value={rol}>
                    {rol}
                  </option>
                ))}
              </Select>
            </div>

            <Button loading={creandoAcceso} onClick={() => void crearAcceso()}>
              Crear acceso
            </Button>

            {errorAcceso ? (
              <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
                {errorAcceso}
              </p>
            ) : null}
          </div>
        </section>

        {/* AUDITORÍA */}
        <section className="kaja-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <i className="fa-solid fa-clipboard-list text-kaja-yellow" aria-hidden="true" /> Auditoría
            </h2>
            <Badge tone="slate">{historial.length} evento(s) de sesión</Badge>
          </div>

          <p className="mt-1 text-[11px] text-slate-500">
            El backend registra <b>LOGIN</b>, <b>USUARIO_CREADO</b> y <b>PLAN_ACTUALIZADO</b> en la
            tabla <code>auditoria</code>. Aquí ves los cambios hechos desde esta sesión.
          </p>

          <div className="mt-3 space-y-2">
            {historial.length === 0 ? (
              <div className="rounded-kaja border border-dashed border-slate-700/80 px-4 py-8 text-center text-sm text-slate-500">
                Aún no hay cambios en esta sesión.
              </div>
            ) : (
              historial.map((evento) => (
                <div
                  key={evento.id}
                  className="rounded-kaja border border-slate-700/70 bg-slate-950/40 px-3 py-2"
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {evento.hora}
                  </span>
                  <span className="text-[12.5px] text-slate-200">{evento.texto}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
