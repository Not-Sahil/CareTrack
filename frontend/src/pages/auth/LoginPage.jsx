import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { useAuth } from '../../hooks/useAuth';
import { DEMO_ACCOUNTS, ROLE_HOME_ROUTES } from '../../utils/constants';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const {
    user,
    loading,
    isAuthenticated,
    isSupabaseConfigured,
    authError,
    loginWithPassword,
    loginAsDemo,
  } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && isAuthenticated && user?.role) {
      navigate(ROLE_HOME_ROUTES[user.role] || '/', { replace: true });
    }
  }, [loading, isAuthenticated, user, navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your hospital email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const signedInUser = await loginWithPassword({ email, password });
      navigate(ROLE_HOME_ROUTES[signedInUser.role] || '/', { replace: true });
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to sign in. Check credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (role) => {
    setErrorMessage('');
    setSubmitting(true);
    try {
      const signedInUser = await loginAsDemo(role);
      navigate(ROLE_HOME_ROUTES[signedInUser.role] || '/', { replace: true });
    } catch (err) {
      setErrorMessage(err?.message || 'Demo login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = errorMessage || authError;

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-navy-900 text-teal-400 shadow-sm">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">
            CareTrack Clinical Portal
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Hospital Patient Monitoring &amp; Discharge Management
          </p>
          <div className="mt-3 flex justify-center">
            {isSupabaseConfigured ? (
              <Badge variant="teal">
                <ShieldCheck className="h-3.5 w-3.5" />
                Supabase Auth Connected
              </Badge>
            ) : (
              <Badge variant="amber">
                Local Demo Mode (Configure frontend/.env for Live Supabase)
              </Badge>
            )}
          </div>
        </div>

        <Card>
          <CardContent className="p-6 sm:p-7">
            {activeError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{activeError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-slate-700"
                >
                  Hospital Email
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="clinician@caretrack.hospital"
                    className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-slate-700"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={submitting}
                className="w-full py-2.5"
              >
                {submitting ? 'Signing In...' : 'Sign In to Workspace'}
              </Button>
            </form>

            <div className="mt-6 border-t border-slate-200 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <UserCheck className="h-3.5 w-3.5 text-teal-600" />
                  Evaluator Demo Access
                </span>
                <span className="text-[11px] text-slate-400">1-Click Sign In</span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.role}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDemoLogin(account.role)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-teal-500 hover:bg-teal-50/60 disabled:opacity-50"
                  >
                    <span className="block text-xs font-semibold text-navy-900">
                      {account.label}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {account.department}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-slate-400">
          Authorized hospital personnel only. Role-based access is enforced by
          Supabase Auth &amp; PostgreSQL RLS.
        </p>
      </div>
    </div>
  );
}
