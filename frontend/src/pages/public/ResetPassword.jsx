import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import { Field, Notice } from '../../components/ui';
import { api } from '../../api/client';

export default function ResetPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [devToken, setDevToken] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Adresse e-mail invalide.');
    setErr('');
    try {
      const r = await api('/auth/mot-de-passe-oublie', { method: 'POST', body: { email: email.trim() } });
      setDevToken(r.devToken || ''); setSent(true);
    } catch (er) { setErr(er.message); }
  };
  return (
    <AuthShell eyebrow="Espace étudiant" headline="Gestion de stage" lead="Un espace unique pour préparer, déposer et suivre votre demande de lettre de recommandation de stage académique.">
      <div className="eyebrow-dark">Espace étudiant</div>
      <h2>Réinitialiser mon mot de passe</h2>
      <p className="muted">Saisissez votre adresse e-mail pour recevoir un lien sécurisé.</p>
      <form className="auth-card stack" onSubmit={submit} noValidate>
        {err && <Notice type="err">{err}</Notice>}
        <Field label="Adresse e-mail"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@exemple.com" /></Field>
        <button className="btn btn-primary btn-block" type="submit">Envoyer le lien de réinitialisation</button>
        {sent
          ? <Notice type="ok" title="Lien envoyé">Si cette adresse correspond à un compte, un lien à usage unique vient d’être envoyé.</Notice>
          : <Notice type="info" title="Lien à usage unique">Ce lien expire rapidement et ne peut être utilisé qu’une seule fois, par sécurité.</Notice>}
        {devToken && <Notice type="info" title="Mode développement"><Link to={`/reinitialiser?token=${devToken}`}>Ouvrir le lien de réinitialisation</Link></Notice>}
        <div className="auth-links"><Link to="/connexion">Retour à la connexion</Link></div>
      </form>
    </AuthShell>
  );
}
