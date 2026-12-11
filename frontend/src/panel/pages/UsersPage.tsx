import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Usuario } from '../../lib/types';
import { formatDateTime } from '../../lib/format';
import { ROLES_USUARIO, esRolPlataforma } from '../../lib/permisos';
import { useAuth } from '../store/auth';
import {
  Badge,
  Button,
  Input,
  Modal,
  PasswordInput,
  Select,
  Spinner,
  useToast
} from '../components/ui';

/* =========================================================================
   USUARIOS â€” paridad con la secciÃ³n `usuarios` del panel legacy
   (legacy panel/js/main.js:1881-1959 + backend usuario.*).

   Reglas conservadas:
   - Listado paginado por empresa (el backend firma empresa_id en el JWT).
   - El desarrollador puede elegir la empresa destino; el resto no.
   - Alta limitada por el plan (`403 LIMITE_USUARIOS`) con upsell PRO.
   - EdiciÃ³n, activaciÃ³n/desactivaciÃ³n y cambio de contraseÃ±a.
   - ExportaciÃ³n a Excel con el endpoint de exportaciones.
   ========================================================================= */

const WHATSAPP_PRO =
  'https://wa.me/573213775435?text=' +
  encodeURIComponent('Hola KAJA, quiero activar el plan PRO para mi empresa');

const PAGE_SIZE = 25;

interface FormularioUsuario {
  nombre: string;
  usuario: string;
  email: string;
  telefono: string;
  rol: string;
  password: string;
  password2: string;
  activo: boolean;
  empresaId: string;
}

function formularioInicial(empresaId: number | null): FormularioUsuario {
  return {
    nombre: '',
    usuario: '',
    email: '',
    telefono: '',
    rol: 'CAJERO',
    password: '',
    password2: '',
    activo: true,
    empresaId: empresaId ? String(empresaId) : ''
  };
}

export function UsersPage() {
  const { empresa: empresaActual, user, role, isGuest, isPrivileged, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const puedeVer = !isGuest && (isPrivileged || can('USUARIO_VER'));
  const puedeCrear = !isGuest && (isPrivileged || can('USUARIO_CREAR'));
  const puedeEditar = !isGuest && (isPrivileged || can('USUARIO_EDITAR'));
  const puedeDesactivar = !isGuest && (isPrivileged || can('USUARIO_DESACTIVAR'));

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  const plan = String(empresaActual?.plan || 'FREE').toUpperCase();
  const limite = empresaActual?.limite_usuarios != null ? Number(empresaActual.limite_usuarios) : null;

  /* ---------------------------------------------------------------------
     EMPRESA DESTINO (solo el desarrollador elige)
     --------------------------------------------------------------------- */
  const empresasQuery = useQuery({
    queryKey: ['admin', 'empresas'],
    queryFn: api.empresas.listar,
    enabled: isDeveloper,
    staleTime: 60_000,
    retry: 1
  });
  const empresas = empresasQuery.data || [];

  const [empresaId, setEmpresaId] = useState<number | null>(
    empresaActual?.id != null ? Number(empresaActual.id) : null
  );

  useEffect(() => {
    if (!isDeveloper) return;
    if (empresaId !== null) return;
    const propia = empresaActual?.id != null ? Number(empresaActual.id) : null;
    const inicial = propia ?? (empresas[0]?.id != null ? Number(empresas[0].id) : null);
    if (inicial !== null) setEmpresaId(inicial);
  }, [isDeveloper, empresaId, empresaActual?.id, empresas]);

  const empresaFiltro = isDeveloper ? empresaId : null;
  const sinEmpresa = isDeveloper && !empresaFiltro;

  /* ---------------------------------------------------------------------
     FILTROS Y LISTADO
     --------------------------------------------------------------------- */
  const [page, setPage] = useState(1);
  const [busqueda, setBusqueda] = useState('');
  const [busquedaAplicada, setBusquedaAplicada] = useState('');
  const [filtroRol, setFiltroRol] = useState('');
  const [filtroActivo, setFiltroActivo] = useState('');

  const usuariosQuery = useQuery({
    queryKey: [
      'admin',
      'usuarios',
      empresaFiltro,
      page,
      busquedaAplicada,
      filtroRol,
      filtroActivo
    ],
    queryFn: () =>
      api.usuarios.listar({
        page,
        pageSize: PAGE_SIZE,
        search: busquedaAplicada,
        rol: filtroRol,
        activo: filtroActivo,
        empresa_id: empresaFiltro ?? undefined
      }),
    enabled: puedeVer && !sinEmpresa,
    staleTime: 15_000,
    retry: 1
  });

  const activosQuery = useQuery({
    queryKey: ['admin', 'usuarios-activos', empresaFiltro],
    queryFn: () =>
      api.usuarios.listar({
        page: 1,
        pageSize: 1,
        activo: 1,
        empresa_id: empresaFiltro ?? undefined
      }),
    enabled: puedeVer && !sinEmpresa,
    staleTime: 15_000,
    retry: 1
  });

  const usuarios = usuariosQuery.data?.data || [];
  const meta = usuariosQuery.data?.meta;
  const total = Number(meta?.total || 0);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activos = Number(activosQuery.data?.meta?.total || 0);
  const limiteAlcanzado = limite !== null && activos >= limite && !isDeveloper;

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const invalidarUsuarios = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'usuarios'] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'usuarios-activos'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const aplicarBusqueda = () => {
    setBusquedaAplicada(busqueda.trim());
    setPage(1);
  };

  const limpiarFiltros = () => {
    setBusqueda('');
    setBusquedaAplicada('');
    setFiltroRol('');
    setFiltroActivo('');
    setPage(1);
  };

  /* ---------------------------------------------------------------------
     CREAR USUARIO
     --------------------------------------------------------------------- */
  const [modalCrear, setModalCrear] = useState(false);
  const [form, setForm] = useState<FormularioUsuario>(() =>
    formularioInicial(empresaActual?.id ?? null)
  );
  const [creando, setCreando] = useState(false);
  const [errorCrear, setErrorCrear] = useState<string | null>(null);
  const [limiteError, setLimiteError] = useState<string | null>(null);

  const abrirCrear = () => {
    setForm(formularioInicial(empresaFiltro));
    setErrorCrear(null);
    setLimiteError(null);
    setModalCrear(true);
  };

  const empresaDestino = isDeveloper ? Number(form.empresaId || 0) : null;

  const crearUsuario = async () => {
    setErrorCrear(null);
    setLimiteError(null);

    if (!form.nombre.trim() || !form.usuario.trim()) {
      setErrorCrear('Nombre y usuario son obligatorios.');
      return;
    }
    if (isDeveloper && !empresaDestino) {
      setErrorCrear('Selecciona la empresa del usuario.');
      return;
    }
    if (form.password.length < 8) {
      setErrorCrear('La contraseÃ±a debe tener al menos 8 caracteres.');
      return;
    }
    if (form.password !== form.password2) {
      setErrorCrear('Las contraseÃ±as no coinciden.');
      return;
    }

    setCreando(true);
    try {
      await api.usuarios.crear({
        nombre: form.nombre.trim(),
        usuario: form.usuario.trim(),
        password: form.password,
        rol: form.rol,
        email: form.email.trim() || null,
        telefono: form.telefono.trim() || null,
        ...(isDeveloper ? { empresa_id: empresaDestino } : {})
      });

      invalidarUsuarios();
      setModalCrear(false);
      toast.ok('Usuario creado correctamente');
    } catch (error) {
      if (error instanceof ApiError && error.codigo === 'LIMITE_USUARIOS') {
        setLimiteError(error.message);
      } else {
        setErrorCrear(error instanceof Error ? error.message : 'No se pudo crear el usuario');
      }
    } finally {
      setCreando(false);
    }
  };

  /* ---------------------------------------------------------------------
     EDITAR USUARIO
     --------------------------------------------------------------------- */
  const [editando, setEditando] = useState<Usuario | null>(null);
  const [editForm, setEditForm] = useState<FormularioUsuario>(() =>
    formularioInicial(empresaActual?.id ?? null)
  );
  const [guardando, setGuardando] = useState(false);
  const [errorEditar, setErrorEditar] = useState<string | null>(null);

  const abrirEditar = (usuario: Usuario) => {
    setEditando(usuario);
    setEditForm({
      nombre: usuario.nombre || '',
      usuario: usuario.usuario,
      email: usuario.email || '',
      telefono: usuario.telefono || '',
      rol: String(usuario.rol || 'CAJERO').toUpperCase(),
      password: '',
      password2: '',
      activo: Number(usuario.activo) === 1,
      empresaId: String(usuario.empresa_id || empresaFiltro || '')
    });
    setErrorEditar(null);
  };

  const guardarUsuario = async () => {
    if (!editando) return;
    setErrorEditar(null);

    if (!editForm.nombre.trim() || !editForm.usuario.trim()) {
      setErrorEditar('Nombre y usuario son obligatorios.');
      return;
    }
    if (editForm.password && editForm.password.length < 8) {
      setErrorEditar('La contraseÃ±a debe tener al menos 8 caracteres.');
      return;
    }
    if (editForm.password && editForm.password !== editForm.password2) {
      setErrorEditar('Las contraseÃ±as no coinciden.');
      return;
    }

    setGuardando(true);
    try {
      await api.usuarios.actualizar(editando.id, {
        nombre: editForm.nombre.trim(),
        usuario: editForm.usuario.trim(),
        rol: editForm.rol,
        email: editForm.email.trim() || null,
        telefono: editForm.telefono.trim() || null,
        ...(isDeveloper ? { empresa_id: Number(editForm.empresaId || 0) } : {})
      });

      /* La edicion legacy no guardaba la contraseÃ±a: se cambia por su endpoint. */
      const empresaDestino = isDeveloper
        ? (Number(editForm.empresaId || 0) || empresaFiltro || editando.empresa_id || undefined)
        : undefined;
      if (editForm.password) {
        await api.usuarios.cambiarPassword(editando.id, editForm.password, empresaDestino);
      }

      const rolTargetEdit = String(editForm.rol || editando.rol || '').toUpperCase();
      const puedeEstadoEdit = isDeveloper || (Number(editando.id) !== Number(user?.id) && rolTargetEdit === 'CAJERO');
      if (editForm.activo !== (Number(editando.activo) === 1)) {
        if (!puedeEstadoEdit) {
          throw new Error('Solo puedes activar o desactivar cajeros de tu empresa');
        }
        await api.usuarios.cambiarEstado(editando.id, editForm.activo ? 1 : 0, empresaDestino);
      }

      invalidarUsuarios();
      setEditando(null);
      toast.ok('Usuario actualizado');
    } catch (error) {
      setErrorEditar(error instanceof Error ? error.message : 'No se pudo actualizar el usuario');
    } finally {
      setGuardando(false);
    }
  };

  /* ---------------------------------------------------------------------
     CONTRASEÃ‘A Y ESTADO
     --------------------------------------------------------------------- */
  const [passwordUsuario, setPasswordUsuario] = useState<Usuario | null>(null);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [errorPassword, setErrorPassword] = useState<string | null>(null);
  const [guardandoPassword, setGuardandoPassword] = useState(false);

  const abrirPassword = (usuario: Usuario) => {
    setPasswordUsuario(usuario);
    setPassword('');
    setPassword2('');
    setErrorPassword(null);
  };

  const guardarPassword = async () => {
    if (!passwordUsuario) return;
    if (password.length < 8) {
      setErrorPassword('La contraseÃ±a debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== password2) {
      setErrorPassword('Las contraseÃ±as no coinciden.');
      return;
    }

    setGuardandoPassword(true);
    setErrorPassword(null);
    try {
      await api.usuarios.cambiarPassword(passwordUsuario.id, password, isDeveloper ? (passwordUsuario.empresa_id ?? empresaFiltro ?? undefined) : undefined);
      setPasswordUsuario(null);
      toast.ok('ContraseÃ±a actualizada');
    } catch (error) {
      setErrorPassword(
        error instanceof Error ? error.message : 'No se pudo cambiar la contraseÃ±a'
      );
    } finally {
      setGuardandoPassword(false);
    }
  };

  const [cambiandoId, setCambiandoId] = useState<number | null>(null);

  const cambiarEstado = async (usuario: Usuario) => {
    const activar = Number(usuario.activo) !== 1;
    setCambiandoId(usuario.id);
    try {
      await api.usuarios.cambiarEstado(usuario.id, activar ? 1 : 0, isDeveloper ? (usuario.empresa_id ?? empresaFiltro ?? undefined) : undefined);
      invalidarUsuarios();
      toast.ok(activar ? 'Usuario activado' : 'Usuario desactivado');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'No se pudo actualizar el estado'
      );
    } finally {
      setCambiandoId(null);
    }
  };

  const eliminarUsuario = async (usuario: Usuario) => {
    if (!isDeveloper) return;
    if (Number(usuario.activo) !== 0) {
      toast.warn('Primero desactiva el usuario');
      return;
    }
    const texto = window.prompt(
      `Para eliminar definitivamente a "${usuario.nombre || usuario.usuario}", escribe ELIMINAR`
    );
    if ((texto || '').trim().toUpperCase() !== 'ELIMINAR') {
      toast.warn('Cancelado: no escribiste ELIMINAR');
      return;
    }

    setCambiandoId(usuario.id);
    try {
      await api.usuarios.eliminar(usuario.id, empresaFiltro ?? undefined);
      invalidarUsuarios();
      toast.ok('Usuario eliminado definitivamente');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar el usuario');
    } finally {
      setCambiandoId(null);
    }
  };

  /* ---------------------------------------------------------------------
     EXPORTAR
     --------------------------------------------------------------------- */
  const [exportando, setExportando] = useState(false);

  const exportar = async () => {
    setExportando(true);
    try {
      await api.exportaciones.usuarios();
      toast.ok('Usuarios exportados a Excel');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar');
    } finally {
      setExportando(false);
    }
  };

  /* ---------------------------------------------------------------------
     OPCIONES DE ROL
     --------------------------------------------------------------------- */
  const rolesCreacion = useMemo(() => {
    const base = [...ROLES_USUARIO] as string[];
    return base;
  }, []);

  const rolesEdicion = useMemo(() => {
    const base = [...ROLES_USUARIO] as string[];
    const actual = String(editando?.rol || '').toUpperCase();
    if (actual && !base.includes(actual)) base.unshift(actual);
    return base;
  }, [editando?.rol]);

  const rolesFiltro = useMemo(() => {
    const base = [...ROLES_USUARIO] as string[];
    if (isDeveloper) base.push('DESARROLLADOR', 'DEVELOPER');
    return base;
  }, [isDeveloper]);

  const cabecera = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          {rolLabel} Â· {usuarioLabel}
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Usuarios</h1>
        <p className="text-sm text-slate-400">
          Accesos, roles y contraseÃ±as del equipo Â· {empresaActual?.nombre || 'Empresa activa'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          loading={exportando}
          disabled={!puedeVer || sinEmpresa}
          onClick={() => void exportar()}
        >
          <i className="fa-solid fa-file-excel text-emerald-300" aria-hidden="true" /> Exportar Excel
        </Button>
        <Button
          variant="gold"
          size="sm"
          disabled={!puedeCrear || sinEmpresa || limiteAlcanzado}
          onClick={abrirCrear}
          title={
            limiteAlcanzado
              ? 'El plan actual no permite mÃ¡s usuarios activos'
              : 'Crear un usuario'
          }
        >
          <i className="fa-solid fa-user-plus" aria-hidden="true" /> Nuevo usuario
        </Button>
      </div>
    </div>
  );

  if (!puedeVer) {
    return (
      <div className="space-y-5">
        {cabecera}
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-6 text-center text-sm text-red-200">
          <i className="fa-solid fa-lock mr-2" aria-hidden="true" />
          Tu rol no tiene permiso <b>USUARIO_VER</b> para consultar usuarios.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {cabecera}

      {/* PLAN Y EMPRESA */}
      <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
        <div
          className={`rounded-kaja border px-4 py-3 text-sm ${
            plan === 'PRO'
              ? 'border-kaja-yellow/40 bg-kaja-yellow/10 text-amber-100'
              : 'border-slate-600/60 bg-slate-900/50 text-slate-300'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Badge tone={plan === 'PRO' ? 'gold' : 'slate'}>
              <i className="fa-solid fa-crown" aria-hidden="true" /> Plan {plan}
            </Badge>
            <span>
              Usuarios activos: <b className="text-white">{activos}</b>
              {limite !== null ? (
                <>
                  {' '}
                  de <b className="text-white">{limite}</b>
                </>
              ) : (
                ' Â· sin lÃ­mite configurado'
              )}
            </span>
            {limiteAlcanzado ? (
              <span className="font-semibold text-amber-200">
                LÃ­mite alcanzado: desactiva un usuario o activa PRO.
              </span>
            ) : null}
          </div>
        </div>

        {isDeveloper ? (
          <div className="rounded-kaja border border-slate-700/60 bg-slate-900/50 px-4 py-2">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Empresa
              <select
                value={empresaFiltro ?? ''}
                onChange={(event) => {
                  setEmpresaId(event.target.value ? Number(event.target.value) : null);
                  setPage(1);
                }}
                className="mt-1 w-full min-w-[210px] rounded-kaja border border-slate-600/70 bg-slate-950/70 px-2 py-1.5 text-xs font-semibold text-white focus:border-kaja-blue focus:outline-none"
              >
                <option value="">Selecciona una empresa</option>
                {empresas.map((empresa) => (
                  <option key={empresa.id} value={empresa.id}>
                    {empresa.nombre} Â· {empresa.nit}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
      </div>

      {plan === 'FREE' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 px-4 py-3 text-sm text-amber-100">
          <span>
            <i className="fa-solid fa-crown mr-2" aria-hidden="true" />
            El plan FREE limita la cantidad de usuarios activos. Activa PRO para ampliar el
            equipo.
          </span>
          <a
            href={WHATSAPP_PRO}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-kaja bg-kaja-yellow px-3 text-xs font-bold text-kaja-bg transition hover:bg-kaja-yellow-strong"
          >
            <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Activar PRO
          </a>
        </div>
      ) : null}

      {sinEmpresa ? (
        <div className="rounded-kaja border border-kaja-yellow/40 bg-slate-900/60 px-4 py-6 text-center text-sm text-slate-300">
          Selecciona una empresa para consultar sus usuarios.
        </div>
      ) : null}

      <section className="kaja-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Equipo</h2>
          <Badge tone="slate">{total} usuario(s)</Badge>
        </div>

        {/* FILTROS */}
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Buscar
            </span>
            <input
              type="text"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  aplicarBusqueda();
                }
              }}
              placeholder="Nombre, usuario o correo"
              className="h-9 min-w-[210px] rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Rol
            </span>
            <select
              value={filtroRol}
              onChange={(event) => {
                setFiltroRol(event.target.value);
                setPage(1);
              }}
              className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
            >
              <option value="">Todos</option>
              {rolesFiltro.map((rol) => (
                <option key={rol} value={rol}>
                  {rol}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Estado
            </span>
            <select
              value={filtroActivo}
              onChange={(event) => {
                setFiltroActivo(event.target.value);
                setPage(1);
              }}
              className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
            >
              <option value="">Todos</option>
              <option value="1">Activos</option>
              <option value="0">Inactivos</option>
            </select>
          </label>

          <Button size="sm" onClick={aplicarBusqueda}>
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" /> Buscar
          </Button>
          <Button variant="secondary" size="sm" onClick={limpiarFiltros}>
            Limpiar
          </Button>
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-700/70 bg-slate-950/30 shadow-sm">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead className="bg-slate-900/95">
              <tr className="text-[11px] uppercase tracking-[0.12em] text-slate-300">
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Nombre</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Usuario</th>
                {isDeveloper ? (
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">
                    Empresa
                  </th>
                ) : null}
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Rol</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Estado</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Creado</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {sinEmpresa ? (
                <tr>
                  <td colSpan={isDeveloper ? 7 : 6} className="px-4 py-8 text-center text-slate-400">
                    Selecciona una empresa.
                  </td>
                </tr>
              ) : usuariosQuery.isLoading ? (
                <tr>
                  <td colSpan={isDeveloper ? 7 : 6} className="px-4 py-8 text-center text-slate-400">
                    <Spinner className="mr-2 h-4 w-4 align-middle text-kaja-blue" />
                    Cargando usuarios...
                  </td>
                </tr>
              ) : usuariosQuery.isError ? (
                <tr>
                  <td colSpan={isDeveloper ? 7 : 6} className="px-4 py-8 text-center text-red-300">
                    {usuariosQuery.error instanceof Error
                      ? usuariosQuery.error.message
                      : 'No se pudieron cargar los usuarios'}
                  </td>
                </tr>
              ) : usuarios.length === 0 ? (
                <tr>
                  <td colSpan={isDeveloper ? 7 : 6} className="px-4 py-8 text-center text-slate-400">
                    No se encontraron usuarios con esos filtros.
                  </td>
                </tr>
              ) : (
                usuarios.map((usuario) => {
                  const activo = Number(usuario.activo) === 1;
                  const esYo = Number(usuario.id) === Number(user?.id);
                  const rolTarget = String(usuario.rol || '').toUpperCase();
                  const puedeCambiarEstado = puedeDesactivar && !esYo && (isDeveloper || rolTarget === 'CAJERO');

                  return (
                    <tr
                      key={usuario.id}
                      className="border-t border-slate-800/70 odd:bg-slate-950/30 hover:bg-kaja-blue/5 transition-colors"
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-kaja-blue/15 text-xs font-bold text-kaja-blue">
                            {String(usuario.nombre || usuario.usuario || '?')
                              .trim()
                              .charAt(0)
                              .toUpperCase()}
                          </span>
                          <span className="min-w-0">
                            <strong className="block truncate text-slate-100">
                              {usuario.nombre || 'Sin nombre'}
                            </strong>
                            {esYo ? (
                              <small className="text-[10px] uppercase tracking-wide text-kaja-yellow">
                                TÃº
                              </small>
                            ) : null}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-slate-300">
                        {usuario.usuario}
                        {usuario.email ? (
                          <small className="block font-sans text-[10px] text-slate-500">
                            {usuario.email}
                          </small>
                        ) : null}
                      </td>
                      {isDeveloper ? (
                        <td className="px-3 py-2 text-slate-300">
                          {usuario.empresa_nombre || 'â€”'}
                        </td>
                      ) : null}
                      <td className="px-3 py-2">
                        <Badge tone={esRolPlataforma(usuario.rol) ? 'gold' : 'blue'}>
                          {usuario.rol}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={activo ? 'green' : 'red'}>
                          {activo ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-400">
                        {usuario.fecha_creacion ? formatDateTime(usuario.fecha_creacion) : 'â€”'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={!puedeEditar}
                            onClick={() => abrirEditar(usuario)}
                            className="rounded border border-slate-500/50 bg-slate-800/80 px-2 py-1 text-[10px] font-bold text-slate-100 hover:border-kaja-blue/60 disabled:opacity-40"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={!puedeEditar}
                            onClick={() => abrirPassword(usuario)}
                            className="rounded border border-slate-500/50 bg-slate-800/80 px-2 py-1 text-[10px] font-bold text-slate-100 hover:border-kaja-blue/60 disabled:opacity-40"
                          >
                            ContraseÃ±a
                          </button>
                          <button
                            type="button"
                            disabled={!puedeCambiarEstado || cambiandoId === usuario.id}
                            onClick={() => void cambiarEstado(usuario)}
                            title={!puedeCambiarEstado && !isDeveloper ? 'Solo puedes activar/desactivar cajeros' : undefined}
                            className={`rounded border px-2 py-1 text-[10px] font-bold disabled:opacity-40 ${
                              activo
                                ? 'border-amber-400/50 bg-amber-950/50 text-amber-200 hover:border-amber-300'
                                : 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200 hover:border-emerald-300'
                            }`}
                          >
                            {cambiandoId === usuario.id
                              ? 'Guardando...'
                              : activo
                                ? 'Desactivar'
                                : 'Activar'}
                          </button>
                          {isDeveloper && !activo ? (
                            <button
                              type="button"
                              disabled={cambiandoId === usuario.id}
                              onClick={() => void eliminarUsuario(usuario)}
                              className="rounded border border-red-400/50 bg-red-950/50 px-2 py-1 text-[10px] font-bold text-red-200 hover:border-red-300 disabled:opacity-40"
                            >
                              Eliminar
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
            {total} usuario(s) Â· {pageCount} pÃ¡gina(s)
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((actual) => Math.max(1, actual - 1))}
            >
              Anterior
            </Button>
            <span className="min-w-[110px] text-center text-xs font-semibold text-slate-300">
              PÃ¡gina {page} de {pageCount}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= pageCount}
              onClick={() => setPage((actual) => Math.min(pageCount, actual + 1))}
            >
              Siguiente
            </Button>
          </div>
        </div>
      </section>

      {/* MODAL CREAR USUARIO */}
      <Modal
        open={modalCrear}
        title="Nuevo usuario"
        onClose={() => setModalCrear(false)}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalCrear(false)}>
              Cancelar
            </Button>
            <Button loading={creando} onClick={() => void crearUsuario()}>
              Crear usuario
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {isDeveloper ? (
            <Select
              label="Empresa"
              value={form.empresaId}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, empresaId: event.target.value }))
              }
            >
              <option value="">Selecciona una empresa</option>
              {empresas.map((empresa) => (
                <option key={empresa.id} value={empresa.id}>
                  {empresa.nombre} Â· {empresa.nit}
                </option>
              ))}
            </Select>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nombre completo"
              placeholder="Nuevo usuario"
              value={form.nombre}
              onChange={(event) => setForm((prev) => ({ ...prev, nombre: event.target.value }))}
            />
            <Input
              label="Usuario"
              placeholder="nuevo.usuario"
              autoComplete="off"
              value={form.usuario}
              onChange={(event) => setForm((prev) => ({ ...prev, usuario: event.target.value }))}
            />
            <Input
              label="Correo (opcional)"
              type="email"
              placeholder="usuario@empresa.com"
              value={form.email}
              onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
            />
            <Input
              label="TelÃ©fono (opcional)"
              placeholder="3000000000"
              value={form.telefono}
              onChange={(event) => setForm((prev) => ({ ...prev, telefono: event.target.value }))}
            />
          </div>

          <Select
            label="Rol"
            value={form.rol}
            onChange={(event) => setForm((prev) => ({ ...prev, rol: event.target.value }))}
            hint="Los roles de plataforma solo los asigna el desarrollador."
          >
            {rolesCreacion.map((rol) => (
              <option key={rol} value={rol}>
                {rol}
              </option>
            ))}
          </Select>

          <div className="grid gap-3 sm:grid-cols-2">
            <PasswordInput
              label="ContraseÃ±a (mÃ­nimo 8 caracteres)"
              placeholder="MÃ­nimo 8 caracteres"
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
            />
            <PasswordInput
              label="Repetir contraseÃ±a"
              placeholder="Repite la contraseÃ±a"
              autoComplete="new-password"
              value={form.password2}
              onChange={(event) => setForm((prev) => ({ ...prev, password2: event.target.value }))}
            />
          </div>

          {limiteError ? (
            <div className="rounded-kaja border border-kaja-yellow/50 bg-kaja-yellow/10 px-3 py-3 text-sm text-amber-100">
              <p className="font-semibold">
                <i className="fa-solid fa-crown mr-2" aria-hidden="true" />
                LÃ­mite del plan alcanzado
              </p>
              <p className="mt-1 text-[12px]">{limiteError}</p>
              <a
                href={WHATSAPP_PRO}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex h-9 items-center gap-2 rounded-kaja bg-kaja-yellow px-3 text-xs font-bold text-kaja-bg transition hover:bg-kaja-yellow-strong"
              >
                <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Activar plan PRO
              </a>
            </div>
          ) : null}

          {errorCrear ? (
            <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {errorCrear}
            </p>
          ) : null}
        </div>
      </Modal>

      {/* MODAL EDITAR USUARIO */}
      <Modal
        open={Boolean(editando)}
        title={`Editar usuario: ${editando?.usuario || ''}`}
        onClose={() => setEditando(null)}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button loading={guardando} onClick={() => void guardarUsuario()}>
              Guardar cambios
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nombre completo"
              value={editForm.nombre}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, nombre: event.target.value }))
              }
            />
            <Input
              label="Usuario"
              value={editForm.usuario}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, usuario: event.target.value }))
              }
            />
            <Input
              label="Correo"
              type="email"
              value={editForm.email}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, email: event.target.value }))
              }
            />
            <Input
              label="TelÃ©fono"
              value={editForm.telefono}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, telefono: event.target.value }))
              }
            />
          </div>

          <Select
            label="Rol"
            value={editForm.rol}
            onChange={(event) => setEditForm((prev) => ({ ...prev, rol: event.target.value }))}
            hint={
              esRolPlataforma(editForm.rol)
                ? 'Rol de plataforma: solo el desarrollador puede modificarlo.'
                : undefined
            }
          >
            {rolesEdicion.map((rol) => (
              <option key={rol} value={rol}>
                {rol}
              </option>
            ))}
          </Select>

          {(() => {
            const rolTarget = String(editForm.rol || editando?.rol || '').toUpperCase();
            const esYoEdit = Number(editando?.id) === Number(user?.id);
            const puedeEstado = isDeveloper || (!esYoEdit && rolTarget === 'CAJERO');
            return (
              <label className={`flex items-center gap-2 text-sm ${puedeEstado ? 'text-slate-300' : 'text-slate-500'}`}>
                <input
                  type="checkbox"
                  checked={editForm.activo}
                  disabled={!puedeEstado}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, activo: event.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-500 bg-slate-950 text-kaja-blue focus:ring-kaja-blue disabled:opacity-40"
                />
                Usuario activo
                {!puedeEstado && !isDeveloper ? (
                  <span className="text-[10px] text-slate-500">(solo cajeros)</span>
                ) : null}
              </label>
            );
          })()}

          <div className="grid gap-3 sm:grid-cols-2">
            <PasswordInput
              label="Nueva contraseÃ±a (opcional)"
              placeholder="Dejar vacÃ­o para no cambiar"
              autoComplete="new-password"
              value={editForm.password}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, password: event.target.value }))
              }
            />
            <PasswordInput
              label="Repetir nueva contraseÃ±a"
              placeholder="Repite la contraseÃ±a"
              autoComplete="new-password"
              value={editForm.password2}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, password2: event.target.value }))
              }
            />
          </div>

          {errorEditar ? (
            <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {errorEditar}
            </p>
          ) : null}
        </div>
      </Modal>

      {/* MODAL CONTRASEÃ‘A */}
      <Modal
        open={Boolean(passwordUsuario)}
        title={`Cambiar contraseÃ±a: ${passwordUsuario?.usuario || ''}`}
        onClose={() => setPasswordUsuario(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPasswordUsuario(null)}>
              Cancelar
            </Button>
            <Button loading={guardandoPassword} onClick={() => void guardarPassword()}>
              Guardar contraseÃ±a
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <PasswordInput
            label="Nueva contraseÃ±a"
            placeholder="MÃ­nimo 8 caracteres"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordInput
            label="Repetir contraseÃ±a"
            placeholder="Repite la contraseÃ±a"
            autoComplete="new-password"
            value={password2}
            onChange={(event) => setPassword2(event.target.value)}
          />
          {errorPassword ? (
            <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {errorPassword}
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}


