import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from '../api/client';
import { disconnectSocket } from '../hooks/useSocket';

const AuthContext = createContext(null);

export const homeFor = (role) => ({ doctor: '/doctor', admin: '/admin' })[role] || '/app';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  const logout = useCallback(() => {
    tokenStore.clear();
    disconnectSocket();
    setUser(null);
  }, []);

  // Restore the session on page load.
  useEffect(() => {
    if (!tokenStore.get()) return;
    api
      .get('/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    window.addEventListener('waitless:unauthorized', logout);
    return () => window.removeEventListener('waitless:unauthorized', logout);
  }, [logout]);

  const login = useCallback(async (email, password) => {
    const { user, token } = await api.post('/auth/login', { email, password });
    tokenStore.set(token);
    setUser(user);
    return user;
  }, []);

  const register = useCallback(async (form) => {
    const { user, token } = await api.post('/auth/register', form);
    tokenStore.set(token);
    setUser(user);
    return user;
  }, []);

  const value = useMemo(() => ({ user, loading, login, register, logout }), [user, loading, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
