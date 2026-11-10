/**
 * KAJA - Panel Core (módulo base)
 * Utilidades, estado y helpers compartidos del panel.
 */
(function () {
  'use strict';
  window.KAJA_CORE = {
    getApiBase() {
      const configured = (window.KAJA_CONFIG && window.KAJA_CONFIG.apiBase) || window.__KAJA_API_BASE__ || '';
      if (configured) return String(configured).replace(/\/+$/, '');
      if (window.location.protocol !== 'file:') return `${window.location.origin}/api`;
      return 'http://localhost:3000/api';
    },
    escapeHtml(valor) {
      if (valor === null || valor === undefined) return '';
      return String(valor)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },
    storage: {
      get(key, fallback) {
        try {
          const raw = JSON.parse(localStorage.getItem(key) || 'null');
          return raw ?? fallback;
        } catch { return fallback; }
      },
      set(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
    }
  };
})();
