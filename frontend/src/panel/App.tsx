import { useEffect, useState } from 'react';
import { useAuth } from './store/auth';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { SalesPage } from './pages/SalesPage';
import { ReporteFacturasPage } from './pages/ReporteFacturasPage';
import { PreventaPage } from './pages/PreventaPage';
import { CompraPage } from './pages/CompraPage';
import { AjusteInventarioPage } from './pages/AjusteInventarioPage';
import { TurnosPage } from './pages/TurnosPage';
import { CierresCajaPage } from './pages/CierresCajaPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { UsersPage } from './pages/UsersPage';
import { RolesPage } from './pages/RolesPage';
import { DeveloperPage } from './pages/DeveloperPage';
import { Shell } from './layout/Shell';
import type { Section } from './layout/Shell';
import { iniciarSync } from '../lib/offline/sync';

const SECCIONES: Section[] = [
  'dashboard',
  'ventas',
  'reporte-facturas',
  'mesas',
  'inventario',
  'ajuste-inventario',
  'compras',
  'turnos',
  'cierres-caja',
  'empresas',
  'usuarios',
  'roles',
  'developer'
];

/* URLs con hash: /panel/#/ventas, /panel/#/inventario, etc.
   Así se pueden marcar y recargar secciones sin rewrites del servidor. */
function leerHash(): Section {
  const valor = String(window.location.hash || '').replace(/^#\/?/, '').split('?')[0];
  return (SECCIONES as string[]).includes(valor) ? (valor as Section) : 'dashboard';
}

export function App() {
  const { token, isGuest } = useAuth();
  const [section, setSection] = useState<Section>(leerHash);

  useEffect(() => {
    const alCambiar = () => setSection(leerHash());
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);

  /* Motor de sincronizacion de la cola offline: arranca una vez por sesion
     (iniciarSync es idempotente) para que las ventas encoladas se envien
     aunque el cajero este en otra seccion, no solo en Punto de venta. */
  useEffect(() => iniciarSync(), []);

  const navegar = (destino: Section) => {
    const hash = destino === 'dashboard' ? '#/' : `#/${destino}`;
    if (window.location.hash !== hash) window.location.hash = hash;
    setSection(destino);
  };

  if (!token && !isGuest) {
    return <LoginPage />;
  }

  return (
    <Shell section={section} onNavigate={navegar}>
      {section === 'dashboard' ? (
        <DashboardPage onNavigate={navegar} />
      ) : section === 'inventario' ? (
        <InventoryPage />
      ) : section === 'mesas' ? (
        <PreventaPage />
      ) : section === 'ajuste-inventario' ? (
        <AjusteInventarioPage />
      ) : section === 'compras' ? (
        <CompraPage />
      ) : section === 'ventas' ? (
        <SalesPage onNavigate={navegar} />
      ) : section === 'reporte-facturas' ? (
        <ReporteFacturasPage />
      ) : section === 'turnos' ? (
        <TurnosPage />
      ) : section === 'cierres-caja' ? (
        <CierresCajaPage />
      ) : section === 'empresas' ? (
        <CompaniesPage />
      ) : section === 'usuarios' ? (
        <UsersPage />
      ) : section === 'roles' ? (
        <RolesPage />
      ) : (
        <DeveloperPage onNavigate={navegar} />
      )}
    </Shell>
  );
}
