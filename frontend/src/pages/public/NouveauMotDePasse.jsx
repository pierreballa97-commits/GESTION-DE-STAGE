import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import { Field, Notice, PasswordInput } from '../../components/ui';
import { api } from '../../api/client';

// Page ouverte depuis le lien reçu par e-mail : /reinitialiser?token=...
export default function NouveauMotDePasse() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const valide = p1.length >= 8 && /[A-Za-z]/.test(p1) && /\d/.test(p1) && p1 === p2;

  const submit = async (e) => {
    e.preventDefault();
    if (!valide) return;
    try {
      await api('/auth/reinitialiser', { method: 'POST', body: { token, password: p1 } });
      setOk(true);
      setTimeout(() => navigate('/connexion'), 1800);
    } catch (er) { setErr(er.message); }
  };

  return (
    <AuthShell eyebrow="Espace étudiant" headline="Gestion de stage" lead="Choisissez un nouveau mot de passe pour retrouver l’accès à votre espace.">
      <div className="eyebrow-dark">Sécurité du compte</div>
      <h2>Nouveau mot de passe</h2>
      <form className="auth-card stack" onSubmit={submit} noValidate>
        {!token && <Notice type="err">Lien invalide : le jeton est manquant.</Notice>}
        {err && <Notice type="err">{err}</Notice>}
        {ok && <Notice type="ok" title="Mot de passe mis à jour">Redirection vers la connexion…</Notice>}
        <Field label="Nouveau mot de passe" hint="8 caractères minimum, avec une lettre et un chiffre"><PasswordInput value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirmer" error={p2 && p1 !== p2 ? 'Les mots de passe ne correspondent pas' : ''}><PasswordInput value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" /></Field>
        <button className="btn btn-primary btn-block" type="submit" disabled={!valide || !token || ok}>Enregistrer le mot de passe</button>
        <div className="auth-links"><Link to="/connexion">Retour à la connexion</Link></div>
      </form>
    </AuthShell>
  );
}
