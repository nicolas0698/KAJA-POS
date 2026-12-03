import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tailwind.css';
import { LandingPage } from './landing/LandingPage';

const container = document.getElementById('app');
if (!container) throw new Error('No se encontro #app en landing/index.html');

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(container).render(
  <StrictMode>
    <LandingPage />
  </StrictMode>
);
