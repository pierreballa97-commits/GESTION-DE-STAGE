import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Protège un espace : redirige vers la connexion propre à ce rôle (pas de sélecteur de rôle).
export default function RequireRole({ role, children }) {
  const { user } = useAuth();
  if (!user || user.role !== role) return <Navigate to={role === 'etudiant' ? '/connexion' : `/${role}/connexion`} replace />;
  return children;
}
