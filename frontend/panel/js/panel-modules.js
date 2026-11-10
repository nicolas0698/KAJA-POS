/**
 * KAJA - Registro de módulos del panel (ES module bridge)
 * Punto de extensión para futura modularización ES.
 */
export const KajaModules = {
  version: '2026.11.10',
  modules: ['core', 'ui', 'api', 'main']
};

export function getModuleInfo() {
  return { ...KajaModules };
}
