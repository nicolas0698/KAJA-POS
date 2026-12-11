/* Modulos habilitados por empresa. NULL/ausente = todos habilitados (compatibilidad). */
const MODULOS_DISPONIBLES = [
  'dashboard',
  'ventas',
  'reporte_facturas',
  'mesas',
  'inventario',
  'ajuste_inventario',
  'compras',
  'turnos',
  'cierres_caja',
  'usuarios',
  'roles',
  'exportaciones'
];

const MODULOS_SET = new Set(MODULOS_DISPONIBLES);

function normalizarModulos(input) {
  if (input === undefined) return undefined; // no tocar
  if (input === null) return null; // todos habilitados
  // Acepta array ['ventas','inventario'] o objeto {ventas:true,...}
  let mapa = {};
  if (Array.isArray(input)) {
    for (const k of MODULOS_DISPONIBLES) mapa[k] = input.includes(k);
  } else if (typeof input === 'object') {
    for (const k of MODULOS_DISPONIBLES) {
      if (Object.prototype.hasOwnProperty.call(input, k)) mapa[k] = Boolean(input[k]);
    }
    // si no vino ninguna clave conocida, invalido
    if (Object.keys(mapa).length === 0) return { __invalid: true };
  } else {
    return { __invalid: true };
  }
  // asegurar todas las claves presentes
  for (const k of MODULOS_DISPONIBLES) {
    if (typeof mapa[k] !== 'boolean') mapa[k] = false;
  }
  return mapa;
}

function moduloHabilitado(modulosEmpresa, clave) {
  if (!clave) return true;
  if (!MODULOS_SET.has(clave)) return true; // claves desconocidas no bloquean
  if (modulosEmpresa == null) return true; // null = todo habilitado (legacy)
  if (Array.isArray(modulosEmpresa)) return modulosEmpresa.includes(clave);
  if (typeof modulosEmpresa === 'object') {
    // si la clave no existe en el objeto, por compatibilidad se considera habilitada
    if (!Object.prototype.hasOwnProperty.call(modulosEmpresa, clave)) return true;
    return Boolean(modulosEmpresa[clave]);
  }
  return true;
}

module.exports = { MODULOS_DISPONIBLES, normalizarModulos, moduloHabilitado };
