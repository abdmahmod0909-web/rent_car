import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import AdminLayout from './components/AdminLayout';
import OwnerLayout from './components/OwnerLayout';
import { Spinner } from './components/ui';
import { Role, useAuth } from './store/auth';

const L = (f: () => Promise<{ default: React.ComponentType }>) => lazy(f);
const Browse = L(() => import('./pages/customer/Browse'));
const Landing = L(() => import('./pages/Landing'));
const CarDetail = L(() => import('./pages/customer/CarDetail'));
const BookingWizard = L(() => import('./pages/customer/BookingWizard'));
const MyBookings = L(() => import('./pages/customer/MyBookings'));
const BookingDetail = L(() => import('./pages/customer/BookingDetail'));
const Profile = L(() => import('./pages/customer/Profile'));
const Chat = L(() => import('./pages/Chat'));
const Notifications = L(() => import('./pages/Notifications'));
const Login = L(() => import('./pages/Login'));
const Register = L(() => import('./pages/Register'));
const OwnerDashboard = L(() => import('./pages/owner/Dashboard'));
const OwnerStore = L(() => import('./pages/owner/StoreProfile'));
const OwnerCars = L(() => import('./pages/owner/Cars'));
const OwnerOrders = L(() => import('./pages/owner/Orders'));
const OwnerOrderDetail = L(() => import('./pages/customer/BookingDetail'));
const OwnerStats = L(() => import('./pages/owner/Stats'));
const OwnerMap = L(() => import('./pages/owner/LiveMap'));
const AdminHome = L(() => import('./pages/admin/Overview'));
const AdminLists = L(() => import('./pages/admin/Lists'));
const AdminContract = L(() => import('./pages/admin/ContractTemplate'));
const AdminOta = L(() => import('./pages/admin/AppUpdates'));
const AdminSettings = L(() => import('./pages/admin/Settings'));

function Guard({ roles, children }: { roles?: Role[]; children: JSX.Element }) {
  const user = useAuth((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}
/** Owners see the sidebar shell on pages they share with customers (chat, notifications, booking detail). */
function RoleShell() {
  const role = useAuth((s) => s.user?.role);
  return role === 'RENTAL_OWNER' ? <OwnerLayout /> : <Outlet />;
}
function Home() {
  const role = useAuth((s) => s.user?.role);
  if (role === 'RENTAL_OWNER') return <Navigate to="/owner" replace />;
  if (role === 'PLATFORM_ADMIN') return <Navigate to="/admin" replace />;
  return <Landing />;
}

export default function App() {
  const C: Role[] = ['CUSTOMER'], O: Role[] = ['RENTAL_OWNER'], A: Role[] = ['PLATFORM_ADMIN'];
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/browse" element={<Browse />} />
          <Route path="/cars/:id" element={<CarDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/cars/:id/book" element={<Guard roles={C}><BookingWizard /></Guard>} />
          <Route path="/bookings" element={<Guard roles={C}><MyBookings /></Guard>} />
          <Route path="/profile" element={<Guard roles={C}><Profile /></Guard>} />
          <Route element={<Guard><RoleShell /></Guard>}>
            <Route path="/bookings/:id" element={<BookingDetail />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/chat/:id" element={<Chat />} />
            <Route path="/notifications" element={<Notifications />} />
          </Route>
          <Route element={<Guard roles={O}><OwnerLayout /></Guard>}>
            <Route path="/owner" element={<OwnerDashboard />} />
            <Route path="/owner/stats" element={<OwnerStats />} />
            <Route path="/owner/store" element={<OwnerStore />} />
            <Route path="/owner/cars" element={<OwnerCars />} />
            <Route path="/owner/orders" element={<OwnerOrders />} />
            <Route path="/owner/orders/:id" element={<OwnerOrderDetail />} />
            <Route path="/owner/map" element={<OwnerMap />} />
            <Route path="/owner/chat" element={<Chat />} />
            <Route path="/owner/chat/:id" element={<Chat />} />
          </Route>
          <Route element={<Guard roles={A}><AdminLayout /></Guard>}>
            <Route path="/admin" element={<AdminHome />} />
            <Route path="/admin/contract" element={<AdminContract />} />
            <Route path="/admin/app-updates" element={<AdminOta />} />
            <Route path="/admin/settings" element={<AdminSettings />} />
            <Route path="/admin/:section" element={<AdminLists />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
