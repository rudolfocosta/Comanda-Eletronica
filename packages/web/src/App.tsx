import { Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Shell } from './components/Shell';
import { LoginPage } from './pages/LoginPage';
import { SetupPage } from './pages/SetupPage';
import { ProductsPage } from './pages/ProductsPage';
import { CustomersPage } from './pages/CustomersPage';
import { NewOrderPage } from './pages/NewOrderPage';
import { OrdersPage } from './pages/OrdersPage';
import { KitchenPage } from './pages/KitchenPage';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { CashierPage } from './pages/CashierPage';
import { HomePage } from './pages/HomePage';
import { UsersPage } from './pages/UsersPage';

type Role = 'admin' | 'garcom' | 'cozinha' | 'entregador';

function RequireAuth({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Layout() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

function Guarded({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  return <RequireAuth roles={roles}>{children}</RequireAuth>;
}

export const routes: RouteObject[] = [
  { path: '/setup', element: <SetupPage onComplete={() => window.location.assign('/login')} /> },
  { path: '/login', element: <LoginPage /> },
  {
    element: <Layout />,
    children: [
      { index: true, element: <Guarded><HomePage /></Guarded> },
      { path: 'produtos', element: <Guarded roles={['admin', 'garcom']}><ProductsPage /></Guarded> },
      { path: 'clientes', element: <Guarded roles={['admin', 'garcom']}><CustomersPage /></Guarded> },
      { path: 'pedidos/novo', element: <Guarded roles={['admin', 'garcom']}><NewOrderPage /></Guarded> },
      { path: 'pedidos', element: <Guarded><OrdersPage /></Guarded> },
      { path: 'cozinha', element: <Guarded roles={['admin', 'cozinha']}><KitchenPage /></Guarded> },
      { path: 'entregas', element: <Guarded roles={['admin', 'entregador']}><DeliveriesPage /></Guarded> },
      { path: 'caixa', element: <Guarded roles={['admin']}><CashierPage /></Guarded> },
      { path: 'usuarios', element: <Guarded roles={['admin']}><UsersPage /></Guarded> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
];
