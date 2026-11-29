import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import api, { LOCATION_KEY, TOKEN_KEY, USER_KEY } from '../services/api';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(readStoredUser); // { userId, email }

  // POST /api/auth/login  { email, password } -> { token, userId, email }
  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/api/auth/login', {
      email: email.trim().toLowerCase(),
      password,
    });
    const profile = { userId: data.userId, email: data.email };
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(profile));
    setToken(data.token);
    setUser(profile);
    return data;
  }, []);

  // POST /api/users/register (UserRegistrationRequest) -> UserDTO, then auto-login
  const signup = useCallback(
    async (payload) => {
      await api.post('/api/users/register', payload);
      return login(payload.email, payload.password);
    },
    [login]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(LOCATION_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ token, user, isAuthenticated: Boolean(token), login, signup, logout }),
    [token, user, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
