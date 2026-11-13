import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tailwind.css';
import { LandingPage } from './landing/LandingPage';

const container = document.getElementById('app');
if (!container) throw new Error('No se encontro #app en landing/index.html');

createRoot(container).render(
  <StrictMode>
    <LandingPage />
  </StrictMode>
);
