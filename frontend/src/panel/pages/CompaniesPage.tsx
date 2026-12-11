import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Empresa } from '../../lib/types';
import { formatDate } from '../../lib/format';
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
import { EmpresaDetalleModal } from '../components/EmpresaDetalleModal';

/* =========================================================================
   EMPRESAS â€” paridad con la secciÃ³n `empresas` del panel legacy
   (legacy panel/js/main.js:1855-1879 + backend empresa.*).

   Reglas conservadas:
   - El desarrollador ve todas las empresas y crea nuevas.
   - Un administrador solo gestiona la suya (el backend firma empresa_id
     en el JWT y responde 403 si intenta otra).
   - El resto de roles con EMPRESA_VER solo consulta.
   - El plan FREE/PRO, vencimiento y lÃ­mite de usuarios solo se cambian
     en la secciÃ³n Desarrollador.
   ========================================================================= */

const ROLES_ADMIN = ['ADMINISTRADOR'] as const;

interface FormularioEmpresa {
  nombre: string;
  nit: string;
  telefono: string;
  empresaDireccion: string;
  empresaTelefono: string;
  empresaRegimen: string;
  empresaResolucion: string;
  empresaPrefijo: string;
  adminNombre: string;
  adminUsuario: string;
  adminEmail: string;
  adminRol: string;
  password: string;
  password2: string;
}

function formularioInicial(): FormularioEmpresa {
  const sugerencia = `admin.${String(Date.now()).slice(-5)}`;
  return {
    nombre: '',
    nit: '',
    telefono: '',
    empresaDireccion: '',
    empresaTelefono: '',
    empresaRegimen: '',
    empresaResolucion: '',
    empresaPrefijo: '',
    adminNombre: '',
    adminUsuario: sugerencia,
    adminEmail: '',
    adminRol: 'ADMINISTRADOR',
    password: '',
    password2: ''
  };
}

interface Credenciales {
  empresa: string;
  nit: string;
  usuario: string;
  password: string;
}

export function CompaniesPage() {
  const { empresa: empresaActual, role, user, isGuest, isPrivileged, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const puedeVer = !isGuest && (isPrivileged || can('EMPRESA_VER'));
  const esAdmin = String(role || '').toUpperCase() === 'ADMINISTRADOR';
  const miEmpresaId = empresaActual?.id != null ? Number(empresaActual.id) : null;

  const usuarioLabel = isGuest
    ? 'Invitado'
    : user?.nombre || user?.username || user?.usuario || 'Usuario';
  const rolLabel = isGuest ? 'INVITADO' : String(role || 'USUARIO');

  const empresasQuery = useQuery({
    queryKey: ['admin', 'empresas'],
    queryFn: api.empresas.listar,
    enabled: puedeVer,
    staleTime: 20_000,
    retry: 1
  });

  const empresas = empresasQuery.data || [];

  const resumen = useMemo(() => {
    const activas = empresas.filter((empresa) => Number(empresa.activo ?? 1) === 1).length;
    const pro = empresas.filter(
      (empresa) => String(empresa.plan || 'FREE').toUpperCase() === 'PRO'
    ).length;
    return { total: empresas.length, activas, pro };
  }, [empresas]);

  const puedeGestionar = (empresa: Empresa): boolean => {
    if (isDeveloper) return true;
    if (!esAdmin || miEmpresaId === null) return false;
    return Number(empresa.id) === miEmpresaId;
  };

  /* ---------------------------------------------------------------------
     CREAR EMPRESA + ADMINISTRADOR
     --------------------------------------------------------------------- */
  const [modalCrear, setModalCrear] = useState(false);
  const [form, setForm] = useState<FormularioEmpresa>(formularioInicial);
  const [errorCrear, setErrorCrear] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [credenciales, setCredenciales] = useState<Credenciales | null>(null);

  const abrirCrear = () => {
    setForm(formularioInicial());
    setErrorCrear(null);
    setModalCrear(true);
  };

  const campo = (key: keyof FormularioEmpresa) => ({
    value: form[key],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((prev) => ({ ...prev, [key]: event.target.value }))
  });

  const crearEmpresa = async () => {
    setErrorCrear(null);

    if (
      !form.nombre.trim() ||
      !form.nit.trim() ||
      !form.adminNombre.trim() ||
      !form.adminUsuario.trim()
    ) {
      setErrorCrear('Completa los datos de la empresa y del administrador.');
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
      const respuesta = await api.empresas.crear(
        {
          nombre: form.nombre.trim(),
          nit: form.nit.trim(),
          direccion: form.empresaDireccion.trim(),
          telefono: form.empresaTelefono.trim(),
          regimen: form.empresaRegimen.trim(),
          resolucion: form.empresaResolucion.trim(),
          prefijo: form.empresaPrefijo.trim()
        },
        {
          nombre: form.adminNombre.trim(),
          usuario: form.adminUsuario.trim(),
          email: form.adminEmail.trim(),
          telefono: form.telefono.trim(),
          rol: form.adminRol,
          password: form.password
        }
      );

      await queryClient.invalidateQueries({ queryKey: ['admin', 'empresas'] });
      setModalCrear(false);
      setCredenciales({
        empresa: respuesta.empresa?.nombre || form.nombre.trim(),
        nit: respuesta.empresa?.nit || form.nit.trim(),
        usuario: respuesta.administrador?.usuario || form.adminUsuario.trim(),
        password: form.password
      });
      toast.ok('Empresa y administrador creados correctamente');
    } catch (error) {
      setErrorCrear(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'No se pudo crear la empresa.'
      );
    } finally {
      setCreando(false);
    }
  };

  const copiarCredenciales = async () => {
    if (!credenciales) return;
    const texto = `NIT: ${credenciales.nit}\nUsuario: ${credenciales.usuario}\nContraseÃ±a: ${credenciales.password}`;
    try {
      await navigator.clipboard.writeText(texto);
      toast.ok('Credenciales copiadas');
    } catch {
      toast.warn('No se pudo copiar. Selecciona el texto manualmente.');
    }
  };

  /* ---------------------------------------------------------------------
     EDITAR EMPRESA
     --------------------------------------------------------------------- */
  const [editando, setEditando] = useState<Empresa | null>(null);
  /* OJITO (solo desarrollador): ver empresa + usuarios + lo que tiene. */
  const [empresaVer, setEmpresaVer] = useState<Empresa | null>(null);
  const [editNombre, setEditNombre] = useState('');
  const [editNit, setEditNit] = useState('');
  const [editDireccion, setEditDireccion] = useState('');
  const [editTelefono, setEditTelefono] = useState('');
  const [editRegimen, setEditRegimen] = useState('');
  const [editResolucion, setEditResolucion] = useState('');
  const [editPrefijo, setEditPrefijo] = useState('');
  const [editIvaTasa, setEditIvaTasa] = useState('19');
  const [guardando, setGuardando] = useState(false);
  const [errorEditar, setErrorEditar] = useState<string | null>(null);

  const abrirEditar = (empresa: Empresa) => {
    setEditando(empresa);
    setEditNombre(empresa.nombre || '');
    setEditNit(empresa.nit || '');
    setEditDireccion(empresa.direccion || '');
    setEditTelefono(empresa.telefono || '');
    setEditRegimen(empresa.regimen || '');
    setEditResolucion(empresa.resolucion || '');
    setEditPrefijo(empresa.prefijo || '');
    setEditIvaTasa(String(empresa.iva_tasa ?? 19));
    setErrorEditar(null);
  };

  const guardarEmpresa = async () => {
    if (!editando) return;
    if (!editNombre.trim() || !editNit.trim()) {
      setErrorEditar('Nombre y NIT son obligatorios.');
      return;
    }

    setGuardando(true);
    setErrorEditar(null);
    try {
      await api.empresas.actualizar(editando.id, {
        nombre: editNombre.trim(),
        nit: editNit.trim(),
        direccion: editDireccion.trim(),
        telefono: editTelefono.trim(),
        regimen: editRegimen.trim(),
        resolucion: editResolucion.trim(),
        prefijo: editPrefijo.trim(),
        iva_tasa: Number(editIvaTasa) || 19
      });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'empresas'] });
      toast.ok('Empresa actualizada');
      setEditando(null);
    } catch (error) {
      setErrorEditar(
        error instanceof Error ? error.message : 'No se pudo actualizar la empresa'
      );
    } finally {
      setGuardando(false);
    }
  };

  /* ---------------------------------------------------------------------
     ESTADO Y ELIMINACIÃ“N
     --------------------------------------------------------------------- */
  const [cambiandoId, setCambiandoId] = useState<number | null>(null);

  const cambiarEstado = async (empresa: Empresa) => {
    const activar = Number(empresa.activo ?? 1) !== 1;
    setCambiandoId(Number(empresa.id));
    try {
      await api.empresas.cambiarEstado(empresa.id, activar ? 1 : 0);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'empresas'] });
      toast.ok(activar ? 'Empresa activada' : 'Empresa desactivada');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'No se pudo actualizar el estado'
      );
    } finally {
      setCambiandoId(null);
    }
  };

  const eliminarEmpresa = async (empresa: Empresa) => {
    if (!isDeveloper) {
      toast.warn('Solo el desarrollador puede eliminar empresas definitivamente');
      return;
    }
    if (Number(empresa.activo ?? 1) !== 0) {
      toast.warn('Primero desactiva la empresa');
      return;
    }

    const texto = window.prompt(
      `Para eliminar definitivamente "${empresa.nombre}", escribe ELIMINAR`
    );
    if ((texto || '').trim().toUpperCase() !== 'ELIMINAR') {
      toast.warn('Cancelado: no escribiste ELIMINAR');
      return;
    }

    try {
      await api.empresas.eliminar(empresa.id);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'empresas'] });
      toast.ok('Empresa eliminada definitivamente');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la empresa');
    }
  };

  /* Limpia el mensaje de error al cerrar el modal de ediciÃ³n. */
  useEffect(() => {
    if (!editando) setErrorEditar(null);
  }, [editando]);

  const cabecera = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          {rolLabel} Â· {usuarioLabel}
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Empresas</h1>
        <p className="text-sm text-slate-400">
          {isDeveloper
            ? 'Control de compaÃ±Ã­as: crea, edita, activa y elimina empresas de la plataforma.'
            : 'Consulta de compaÃ±Ã­as registradas. Solo puedes gestionar tu propia empresa.'}
        </p>
      </div>

      {isDeveloper ? (
        <Button variant="gold" size="sm" onClick={abrirCrear}>
          <i className="fa-solid fa-plus" aria-hidden="true" /> Nueva empresa
        </Button>
      ) : null}
    </div>
  );

  if (!puedeVer) {
    return (
      <div className="space-y-5">
        {cabecera}
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-6 text-center text-sm text-red-200">
          <i className="fa-solid fa-lock mr-2" aria-hidden="true" />
          Tu rol no tiene permiso <b>EMPRESA_VER</b> para consultar empresas.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {cabecera}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="kaja-panel px-4 py-3">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Empresas
          </span>
          <strong className="text-xl text-white">{resumen.total}</strong>
        </div>
        <div className="kaja-panel px-4 py-3">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Activas
          </span>
          <strong className="text-xl text-emerald-300">{resumen.activas}</strong>
        </div>
        <div className="kaja-panel px-4 py-3">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Plan PRO
          </span>
          <strong className="text-xl text-kaja-yellow">{resumen.pro}</strong>
        </div>
      </div>

      <section className="kaja-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">CompaÃ±Ã­as registradas</h2>
          <Badge tone="slate">{empresas.length} empresa(s)</Badge>
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-700/70 bg-slate-950/30 shadow-sm">
          <table className="w-full min-w-[960px] border-collapse text-sm">
            <thead className="bg-slate-900/95">
              <tr className="text-[11px] uppercase tracking-[0.12em] text-slate-300">
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Empresa</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">NIT</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Plan</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Vence</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">LÃ­mite</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Estado</th>
                <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {empresasQuery.isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    <Spinner className="mr-2 h-4 w-4 align-middle text-kaja-blue" />
                    Cargando empresas...
                  </td>
                </tr>
              ) : empresasQuery.isError ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-red-300">
                    {empresasQuery.error instanceof Error
                      ? empresasQuery.error.message
                      : 'No se pudieron cargar las empresas'}
                  </td>
                </tr>
              ) : empresas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No hay empresas registradas.
                  </td>
                </tr>
              ) : (
                empresas.map((empresa) => {
                  const activa = Number(empresa.activo ?? 1) === 1;
                  const plan = String(empresa.plan || 'FREE').toUpperCase();
                  const gestionable = puedeGestionar(empresa);
                  const propia = miEmpresaId !== null && Number(empresa.id) === miEmpresaId;

                  return (
                    <tr
                      key={empresa.id}
                      className="border-t border-slate-800/70 odd:bg-slate-950/30 hover:bg-kaja-blue/5 transition-colors"
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-kaja-blue/15 text-xs font-bold text-kaja-blue">
                            {String(empresa.nombre || '?').trim().charAt(0).toUpperCase()}
                          </span>
                          <span className="min-w-0">
                            <strong className="block truncate text-slate-100">
                              {empresa.nombre}
                            </strong>
                            {propia ? (
                              <small className="text-[10px] uppercase tracking-wide text-kaja-yellow">
                                Tu empresa
                              </small>
                            ) : null}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-slate-300">{empresa.nit}</td>
                      <td className="px-3 py-2">
                        <Badge tone={plan === 'PRO' ? 'gold' : 'slate'}>{plan}</Badge>
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {empresa.plan_vence ? formatDate(empresa.plan_vence) : 'Sin vencimiento'}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {empresa.limite_usuarios ?? 'â€”'}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={activa ? 'green' : 'red'}>
                          {activa ? 'Activa' : 'Inactiva'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1.5">
                        {isDeveloper ? (
                          <button
                            type="button"
                            aria-label={`Ver ${empresa.nombre || 'empresa'}`}
                            title="Ver usuarios y lo que tiene"
                            onClick={() => setEmpresaVer(empresa)}
                            className="rounded border border-kaja-blue/50 bg-kaja-blue/10 px-2 py-1 text-[10px] font-bold text-kaja-blue hover:border-kaja-blue/70"
                          >
                            <i className="fa-solid fa-eye" aria-hidden="true" />
                          </button>
                        ) : null}
                        {gestionable ? (
                          <>
                            <button
                              type="button"
                              onClick={() => abrirEditar(empresa)}
                              className="rounded border border-slate-500/50 bg-slate-800/80 px-2 py-1 text-[10px] font-bold text-slate-100 hover:border-kaja-blue/60"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              disabled={cambiandoId === Number(empresa.id)}
                              onClick={() => void cambiarEstado(empresa)}
                              className="rounded border border-amber-400/50 bg-amber-950/50 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-300 disabled:opacity-50"
                            >
                              {cambiandoId === Number(empresa.id)
                                ? 'Guardando...'
                                : activa
                                  ? 'Desactivar'
                                  : 'Activar'}
                            </button>
                            {isDeveloper && !activa ? (
                              <button
                                type="button"
                                onClick={() => void eliminarEmpresa(empresa)}
                                className="rounded border border-red-400/50 bg-red-950/50 px-2 py-1 text-[10px] font-bold text-red-200 hover:border-red-300"
                              >
                                Eliminar
                              </button>
                            ) : null}
                          </>
                        ) : (
                          <span className="inline-flex rounded-full border border-slate-500/40 bg-slate-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            Solo lectura
                          </span>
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

        {!isDeveloper ? (
          <p className="mt-3 text-[11px] text-slate-500">
            <i className="fa-solid fa-circle-info mr-1" aria-hidden="true" />
            El plan, el vencimiento y el lÃ­mite de usuarios solo los cambia el rol
            DESARROLLADOR desde la secciÃ³n Desarrollador web.
          </p>
        ) : null}
      </section>

      {/* OJITO â€” solo desarrollador: ver empresa + usuarios + lo que tiene */}
      <EmpresaDetalleModal
        empresa={empresaVer}
        open={!!empresaVer}
        onClose={() => setEmpresaVer(null)}
        isDeveloper={isDeveloper}
      />

      {/* MODAL CREAR EMPRESA */}
      <Modal
        open={modalCrear}
        title="Crear empresa"
        onClose={() => setModalCrear(false)}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalCrear(false)}>
              Cancelar
            </Button>
            <Button loading={creando} onClick={() => void crearEmpresa()}>
              Crear empresa
            </Button>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          <fieldset className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-4">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-kaja-blue">
              <i className="fa-solid fa-building mr-1.5" aria-hidden="true" /> Datos de la empresa
            </legend>
            <div className="space-y-3">
              <Input
                label="Nombre o razÃ³n social"
                placeholder="Comercializadora del Norte S.A.S."
                value={form.nombre}
                onChange={campo('nombre').onChange}
              />
              <Input
                label="NIT"
                placeholder="900123456-7"
                value={form.nit}
                onChange={campo('nit').onChange}
              />
              <Input
                label="DirecciÃ³n (opcional)"
                placeholder="Calle 10 #5-25, BogotÃ¡"
                value={form.empresaDireccion}
                onChange={campo('empresaDireccion').onChange}
              />
              <Input
                label="TelÃ©fono de la empresa (opcional)"
                placeholder="6010000000"
                value={form.empresaTelefono}
                onChange={campo('empresaTelefono').onChange}
              />
              <Input
                label="RÃ©gimen (opcional)"
                placeholder="Responsable de IVA"
                value={form.empresaRegimen}
                onChange={campo('empresaRegimen').onChange}
              />
              <Input
                label="ResoluciÃ³n de facturaciÃ³n (opcional)"
                placeholder="ResoluciÃ³n DIAN 18764000123456 del 2026-01-01"
                value={form.empresaResolucion}
                onChange={campo('empresaResolucion').onChange}
              />
              <Input
                label="Prefijo de factura (opcional)"
                placeholder="FAC"
                value={form.empresaPrefijo}
                onChange={campo('empresaPrefijo').onChange}
              />
              <Input
                label="TelÃ©fono del administrador (opcional)"
                placeholder="3000000000"
                value={form.telefono}
                onChange={campo('telefono').onChange}
              />
            </div>
          </fieldset>

          <fieldset className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-4">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-kaja-blue">
              <i className="fa-solid fa-user-gear mr-1.5" aria-hidden="true" /> Usuario administrador
            </legend>
            <div className="space-y-3">
              <Input
                label="Nombre completo"
                placeholder="Ana GÃ³mez"
                value={form.adminNombre}
                onChange={campo('adminNombre').onChange}
              />
              <Input
                label="Usuario"
                value={form.adminUsuario}
                onChange={campo('adminUsuario').onChange}
              />
              <Input
                label="Correo (opcional)"
                type="email"
                placeholder="ana@empresa.com"
                value={form.adminEmail}
                onChange={campo('adminEmail').onChange}
              />
              <Select
                label="Rol"
                value={form.adminRol}
                onChange={campo('adminRol').onChange}
              >
                {ROLES_ADMIN.map((rol) => (
                  <option key={rol} value={rol}>
                    {rol}
                  </option>
                ))}
              </Select>
            </div>
          </fieldset>

          <fieldset className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-4 md:col-span-2">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-kaja-blue">
              <i className="fa-solid fa-key mr-1.5" aria-hidden="true" /> ContraseÃ±a de acceso
            </legend>
            <div className="grid gap-3 md:grid-cols-2">
              <PasswordInput
                label="ContraseÃ±a (mÃ­nimo 8 caracteres)"
                placeholder="MÃ­nimo 8 caracteres"
                value={form.password}
                onChange={campo('password').onChange}
                autoComplete="new-password"
              />
              <PasswordInput
                label="Repetir contraseÃ±a"
                placeholder="Repite la contraseÃ±a"
                value={form.password2}
                onChange={campo('password2').onChange}
                autoComplete="new-password"
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              <i className="fa-solid fa-circle-info mr-1" aria-hidden="true" />
              Guarda esta contraseÃ±a: es la que usarÃ¡ el administrador para entrar.
            </p>
          </fieldset>
        </div>

        {errorCrear ? (
          <p className="mt-3 rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
            {errorCrear}
          </p>
        ) : null}
      </Modal>

      {/* MODAL CREDENCIALES CREADAS */}
      <Modal
        open={Boolean(credenciales)}
        title="Empresa creada"
        onClose={() => setCredenciales(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCredenciales(null)}>
              Cerrar
            </Button>
            <Button variant="gold" onClick={() => void copiarCredenciales()}>
              <i className="fa-solid fa-copy" aria-hidden="true" /> Copiar
            </Button>
          </>
        }
      >
        {credenciales ? (
          <div className="space-y-3">
            <div className="rounded-kaja border border-emerald-400/40 bg-emerald-950/30 px-4 py-3 text-center">
              <i className="fa-solid fa-circle-check text-2xl text-emerald-300" aria-hidden="true" />
              <p className="mt-1 text-sm font-bold text-emerald-200">
                {credenciales.empresa}
              </p>
              <p className="text-[11px] text-slate-400">NIT {credenciales.nit}</p>
            </div>
            <p className="text-sm text-slate-300">
              Guarda estas credenciales: son la Ãºnica forma de entrar al sistema.
            </p>
            <div className="space-y-2 rounded-kaja border border-slate-700/70 bg-slate-950/60 p-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] uppercase tracking-wide text-slate-500">NIT</span>
                <strong className="font-mono text-slate-100">{credenciales.nit}</strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] uppercase tracking-wide text-slate-500">Usuario</span>
                <strong className="font-mono text-slate-100">{credenciales.usuario}</strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] uppercase tracking-wide text-slate-500">ContraseÃ±a</span>
                <strong className="break-all font-mono text-kaja-yellow">{credenciales.password}</strong>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* MODAL EDITAR EMPRESA */}
      <Modal
        open={Boolean(editando)}
        title={`Editar empresa: ${editando?.nombre || ''}`}
        onClose={() => setEditando(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button loading={guardando} onClick={() => void guardarEmpresa()}>
              Guardar cambios
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Nombre o razÃ³n social"
            value={editNombre}
            onChange={(event) => setEditNombre(event.target.value)}
          />
          <Input
            label="NIT"
            value={editNit}
            onChange={(event) => setEditNit(event.target.value)}
          />
          <Input
            label="DirecciÃ³n (opcional)"
            placeholder="Calle 10 #5-25, BogotÃ¡"
            value={editDireccion}
            onChange={(event) => setEditDireccion(event.target.value)}
          />
          <Input
            label="TelÃ©fono de la empresa (opcional)"
            placeholder="6010000000"
            value={editTelefono}
            onChange={(event) => setEditTelefono(event.target.value)}
          />
          <Input
            label="RÃ©gimen (opcional)"
            placeholder="Responsable de IVA"
            value={editRegimen}
            onChange={(event) => setEditRegimen(event.target.value)}
          />
          <Input
            label="ResoluciÃ³n de facturaciÃ³n (opcional)"
            placeholder="ResoluciÃ³n DIAN 18764000123456 del 2026-01-01"
            value={editResolucion}
            onChange={(event) => setEditResolucion(event.target.value)}
          />
          <Input
            label="Prefijo de factura (opcional)"
            placeholder="FAC"
            value={editPrefijo}
            onChange={(event) => setEditPrefijo(event.target.value)}
          />
          <Input
            label="Tasa de IVA (%)"
            type="number"
            min={0}
            max={100}
            value={editIvaTasa}
            onChange={(event) => setEditIvaTasa(event.target.value)}
          />
          <p className="text-[11px] text-slate-500">
            La resoluciÃ³n activa el tÃ­tulo Â«Factura electrÃ³nicaÂ» y el CUFE en la
            factura. Sin resoluciÃ³n se imprime Â«Factura de ventaÂ».
          </p>
          {errorEditar ? (
            <p className="rounded-kaja border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {errorEditar}
            </p>
          ) : null}
          {isDeveloper && editando ? (
            <div className="rounded-kaja border border-slate-700/70 bg-slate-950/50 px-3 py-2 text-[11px] text-slate-400">
              Plan actual: <b className="text-slate-200">{editando.plan || 'FREE'}</b> Â· LÃ­mite:{' '}
              <b className="text-slate-200">{editando.limite_usuarios ?? 'â€”'}</b>. CÃ¡mbialos desde
              Desarrollador web.
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}


