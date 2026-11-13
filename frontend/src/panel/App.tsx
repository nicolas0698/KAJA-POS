import { useState } from 'react';
import { useAuth } from './store/auth';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { SalesPage } from './pages/SalesPage';
import { TurnosPage } from './pages/TurnosPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { UsersPage } from './pages/UsersPage';
import { RolesPage } from './pages/RolesPage';
import { DeveloperPage } from './pages/DeveloperPage';
import { Shell } from './layout/Shell';
import type { Section } from './layout/Shell';

export function App() {
  const { token, isGuest } = useAuth();
  const [section, setSection] = useState<Section>('dashboard');

  if (!token && !isGuest) {
    return <LoginPage />;
  }

  return (
    <Shell section={section} onNavigate={setSection}>
      {section === 'dashboard' ? (
        <DashboardPage onNavigate={setSection} />
      ) : section === 'inventario' ? (
        <InventoryPage />
      ) : section === 'ventas' ? (
        <SalesPage />
      ) : section === 'turnos' ? (
        <TurnosPage />
      ) : section === 'empresas' ? (
        <CompaniesPage />
      ) : section === 'usuarios' ? (
        <UsersPage />
      ) : section === 'roles' ? (
        <RolesPage />
      ) : (
        <DeveloperPage onNavigate={setSection} />
      )}
    </Shell>
  );
}
