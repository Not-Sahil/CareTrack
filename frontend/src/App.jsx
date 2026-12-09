import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import { DashboardLayout } from './layouts/DashboardLayout';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { LoginPage } from './pages/auth/LoginPage';
import { PatientDetailPage } from './pages/common/PatientDetailPage';
import { DoctorDashboard } from './pages/doctor/DoctorDashboard';
import { NurseDashboard } from './pages/nurse/NurseDashboard';
import { ROLE_HOME_ROUTES, ROLES } from './utils/constants';

function RootRedirect() {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={ROLE_HOME_ROUTES[user.role] || '/login'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute allowedRoles={[ROLES.NURSE]} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/nurse" element={<NurseDashboard />} />
            </Route>
          </Route>

          <Route element={<ProtectedRoute allowedRoles={[ROLES.DOCTOR]} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/doctor" element={<DoctorDashboard />} />
            </Route>
          </Route>

          <Route element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/admin" element={<AdminDashboard />} />
            </Route>
          </Route>

          <Route
            element={
              <ProtectedRoute
                allowedRoles={[ROLES.NURSE, ROLES.DOCTOR, ROLES.ADMIN]}
              />
            }
          >
            <Route element={<DashboardLayout />}>
              <Route
                path="/patients/:patientId"
                element={<PatientDetailPage />}
              />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
