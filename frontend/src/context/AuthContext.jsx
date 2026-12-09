import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { authApi } from '../services/api';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import { DEMO_ACCOUNTS, ROLES } from '../utils/constants';

export const AuthContext = createContext(null);

const LOCAL_DEMO_STORAGE_KEY = 'caretrack_demo_user';
const TOKEN_STORAGE_KEY = 'caretrack_token';

function readLocalDemoUser() {
  try {
    const raw = localStorage.getItem(LOCAL_DEMO_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function isValidRole(role) {
  return Object.values(ROLES).includes(role);
}

async function resolveProfileFromSupabase(supabaseUser) {
  const metadata = supabaseUser.user_metadata || {};
  let profile = null;

  if (supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, role, department, is_active')
      .eq('id', supabaseUser.id)
      .maybeSingle();

    if (!error && data) {
      profile = data;
    }
  }

  const role = profile?.role || metadata.role;
  if (!isValidRole(role)) {
    throw new Error('Your account does not have a valid CareTrack clinical role.');
  }

  if (profile && profile.is_active === false) {
    throw new Error('This staff account is deactivated. Contact an Administrator.');
  }

  return {
    id: supabaseUser.id,
    email: profile?.email || supabaseUser.email,
    name:
      profile?.full_name ||
      metadata.full_name ||
      supabaseUser.email?.split('@')[0] ||
      'Clinical Staff',
    role,
    department: profile?.department || metadata.department || null,
    authMode: 'supabase',
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let active = true;

    async function initializeSession() {
      if (!isSupabaseConfigured || !supabase) {
        if (active) {
          setUser(readLocalDemoUser());
          setLoading(false);
        }
        return;
      }

      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          throw error;
        }

        const session = data?.session;
        if (session?.user) {
          localStorage.setItem(TOKEN_STORAGE_KEY, session.access_token);
          const resolvedUser = await resolveProfileFromSupabase(session.user);
          if (active) {
            setUser(resolvedUser);
          }
        } else if (active) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setUser(null);
        }
      } catch (err) {
        if (active) {
          setAuthError(err?.message || 'Failed to restore authentication session.');
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    initializeSession();

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        active = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!active) return;

      if (!session?.user) {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setUser(null);
        setLoading(false);
        return;
      }

      try {
        localStorage.setItem(TOKEN_STORAGE_KEY, session.access_token);
        const resolvedUser = await resolveProfileFromSupabase(session.user);
        if (active) {
          setUser(resolvedUser);
          setAuthError('');
        }
      } catch (err) {
        if (active) {
          setAuthError(err?.message || 'Unable to verify staff role.');
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const loginWithPassword = useCallback(async ({ email, password }) => {
    setAuthError('');
    const normalizedEmail = email.trim().toLowerCase();

    if (!isSupabaseConfigured || !supabase) {
      const matchedDemo = DEMO_ACCOUNTS.find(
        (account) =>
          account.email.toLowerCase() === normalizedEmail &&
          account.password === password
      );

      if (!matchedDemo) {
        const message =
          'Supabase is not configured in frontend/.env. Use one of the Demo Access buttons below or add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';
        setAuthError(message);
        throw new Error(message);
      }

      const localUser = {
        id: `demo-${matchedDemo.role}`,
        email: matchedDemo.email,
        name: matchedDemo.name,
        role: matchedDemo.role,
        department: matchedDemo.department,
        authMode: 'local-demo',
      };
      localStorage.setItem(LOCAL_DEMO_STORAGE_KEY, JSON.stringify(localUser));
      setUser(localUser);
      return localUser;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (error) {
      setAuthError(error.message);
      throw error;
    }

    if (!data?.session?.user) {
      const message = 'Authentication failed: no active session returned.';
      setAuthError(message);
      throw new Error(message);
    }

    localStorage.setItem(TOKEN_STORAGE_KEY, data.session.access_token);
    const resolvedUser = await resolveProfileFromSupabase(data.session.user);
    setUser(resolvedUser);
    return resolvedUser;
  }, []);

  const loginAsDemo = useCallback(
    async (role) => {
      const account = DEMO_ACCOUNTS.find((item) => item.role === role);
      if (!account) {
        throw new Error(`Unsupported demo role: ${role}`);
      }
      return loginWithPassword({
        email: account.email,
        password: account.password,
      });
    },
    [loginWithPassword]
  );

  const logout = useCallback(async () => {
    setAuthError('');
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);

    if (token && isSupabaseConfigured) {
      try {
        await authApi.logoutBackend();
      } catch {
        // Proceed with client sign-out even if backend is unreachable
      }
    }

    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }

    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(LOCAL_DEMO_STORAGE_KEY);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      authError,
      isAuthenticated: Boolean(user),
      isSupabaseConfigured,
      loginWithPassword,
      loginAsDemo,
      logout,
      clearAuthError: () => setAuthError(''),
    }),
    [user, loading, authError, loginWithPassword, loginAsDemo, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
