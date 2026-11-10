/**
 * KAJA - Panel UI (módulo de interfaz)
 * Helpers de UI compartidos: toasts, modales y utilidades visuales.
 */
(function () {
  'use strict';
  window.KAJA_UI = {
    toast(msg, type = 'info') {
      if (typeof window.toastKaja === 'function') return window.toastKaja(msg, type);
      console.log('[KAJA]', type, msg);
    },
    async confirm(message) {
      if (typeof window.confirmKaja === 'function') return window.confirmKaja(message);
      return window.confirm(String(message || '¿Confirmar?'));
    }
  };
})();
