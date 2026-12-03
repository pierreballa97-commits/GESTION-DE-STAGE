import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import { Field, Notice, PasswordInput } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';

const CONFIG = {
  etudiant: {
    titre: 'Connexion étudiant', sous: 'Accédez à vos demandes et à vos documents.',
    headline: <>Votre parcours de stage,<br />dans un espace sécurisé et traçable.</>,
    lead: 'Centralisez les demandes de lettres de recommandation, suivez chaque étape et accédez aux documents officiels de l’ENSPD.',
    photo: 'photo-etudiant.jpg', placeholder: 'nom.prenom@enspd-udo.cm', dest: '/etudiant', note: 'Connexion réservée à l’espace étudiant',
  },
  direction: {
    titre: 'Connexion Direction', sous: 'Accédez à la file de contrôle et aux lettres à publier.',
    headline: <>Le contrôle administratif,<br />dans un espace sécurisé et traçable.</>,
    lead: 'Contrôlez la conformité des dossiers, retournez-les à l’étudiant si nécessaire et publiez les lettres signées.',
    photo: 'photo-direction.jpg', placeholder: 'prenom.nom@enspd-udo.cm', dest: '/direction', note: 'Connexion réservée à l’espace Direction',
  },
  directeur: {
    titre: 'Connexion Directeur', sous: 'Accédez aux validations et signatures officielles.',
    headline: <>La signature officielle,<br />dans un espace sécurisé et traçable.</>,
    lead: 'Signez les lettres approuvées avec votre certificat et suivez l’historique des signatures.',
    photo: 'photo-directeur.jpg', placeholder: 'directeur@enspd-udo.cm', dest: '/directeur', note: 'Authentification renforcée recommandée',
  },
};

export default function Login({ role }) {
  const c = CONFIG[role];
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [pwd, setPwd] = useState('');
  const [erreur, setErreur] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return setErreur(role === 'etudiant' ? 'Saisissez votre e-mail ou votre matricule.' : 'Saisissez votre adresse e-mail.');
    if (!pwd) return setErreur('Saisissez votre mot de passe.');
    setErreur(''); setBusy(true);
    try {
      await login(role, { identifiant: email.trim(), password: pwd });
      navigate(c.dest);
    } catch (err) {
      setErreur(err.message);
    } finally { setBusy(false); }
  };

  return (
    <AuthShell headline={c.headline} lead={c.lead} photo={c.photo}>
      <div className="eyebrow-dark">Authentification</div>
      <h2>{c.titre}</h2>
      <p className="muted">{c.sous}</p>
      <form className="auth-card stack" onSubmit={submit} noValidate>
        {erreur && <Notice type="err">{erreur}</Notice>}
        <Field label={role === 'etudiant' ? 'E-mail ou matricule' : 'Adresse e-mail'}>
          <input className="input" type="text" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={c.placeholder} autoComplete="username" />
        </Field>
        <Field label="Mot de passe"><PasswordInput value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="current-password" /></Field>
        <div className="row between">
          <label className="checkbox"><input type="checkbox" /> Se souvenir de moi</label>
          <Link to="/mot-de-passe-oublie" className="small">Mot de passe oublié ?</Link>
        </div>
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        <div className="auth-links">
          <span className="muted">{c.note}</span>
          {role === 'etudiant' && <span>Pas encore de compte ? <Link to="/inscription">Créer un compte étudiant</Link></span>}
          {role === 'direction' && <Link to="/direction/activation">Compte créé par le Directeur ? Activer mon accès</Link>}
        </div>
      </form>
      <div className="auth-links">
        {role === 'etudiant' && <span className="muted">Vous faites partie du personnel ? <Link to="/direction/connexion">Accès Direction</Link></span>}
        {role === 'direction' && <Link to="/directeur/connexion">Accès Directeur</Link>}
        {role === 'directeur' && <Link to="/direction/connexion">Retour à l’accès Direction</Link>}
        <Link to="/verification">Vérifier l’authenticité d’une lettre</Link>
      </div>
    </AuthShell>
  );
}
