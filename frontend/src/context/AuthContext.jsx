import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setToken, setUnauthorizedHandler, hasToken } from '../api/client';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const KEY = 'enspd-session';
const read = () => { try { return hasToken() ? JSON.parse(sessionStorage.getItem(KEY)) : null; } catch { return null; } };

const LOGIN = {
  etudiant: (c) => ({ path: '/auth/etudiant/connexion', body: { identifiant: c.identifiant, password: c.password } }),
  direction: (c) => ({ path: '/auth/direction/connexion', body: { email: c.identifiant, password: c.password } }),
  directeur: (c) => ({ path: '/auth/directeur/connexion', body: { email: c.identifiant, password: c.password } }),
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(read);
  const persist = useCallback((u) => {
    setUser(u);
    try { u ? sessionStorage.setItem(KEY, JSON.stringify(u)) : sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  }, []);

  // Ouvre une session à partir d'une réponse { token, user } de l'API
  const applySession = useCallback(({ token, user: u }) => { setToken(token); persist(u); return u; }, [persist]);
  const logout = useCallback(() => { setToken(null); persist(null); }, [persist]);
  useEffect(() => { setUnauthorizedHandler(logout); }, [logout]);

  const login = async (role, { identifiant, password }) => {
    const { path, body } = LOGIN[role]({ identifiant, password });
    return applySession(await api(path, { method: 'POST', body }));
  };
  const updateUser = (changes) => persist({ ...user, ...changes });

  return <AuthContext.Provider value={{ user, login, applySession, logout, updateUser }}>{children}</AuthContext.Provider>;
}
