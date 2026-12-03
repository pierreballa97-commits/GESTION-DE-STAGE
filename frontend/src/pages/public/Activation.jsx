import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import Icon from '../../components/Icon';
import { Field, Notice } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { useToast } from '../../context/UIContext';

export default function Activation() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { applySession } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [email, setEmail] = useState(state?.email || '');
  const [devCode, setDevCode] = useState(state?.devCode || '');

  const confirm = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Indiquez l’adresse e-mail utilisée à l’inscription.');
    if (!/^\d{6}$/.test(code)) return setErr('Saisissez le code à 6 chiffres reçu par e-mail.');
    try {
      applySession(await api('/auth/activation', { method: 'POST', body: { email: email.trim(), code } }));
      navigate('/etudiant');
    } catch (er) { setErr(er.message); }
  };
  const renvoyer = async () => {
    try {
      const r = await api('/auth/activation/renvoyer', { method: 'POST', body: { email: email.trim() } });
      if (r.devCode) setDevCode(r.devCode);
      toast('Un nouveau code a été envoyé.');
    } catch (er) { setErr(er.message); }
  };

  return (
    <AuthShell eyebrow="Espace étudiant" headline="Gestion de stage" lead="Un espace unique pour préparer, déposer et suivre votre demande de lettre de recommandation de stage académique.">
      <div className="eyebrow-dark">Espace étudiant</div>
      <h2>Activer mon compte</h2>
      <form className="auth-card stack" onSubmit={confirm} noValidate style={{ textAlign: 'center' }}>
        <div className="big-check"><Icon name="check" /></div>
        <div><b style={{ fontSize: 17 }}>Vérifiez votre adresse e-mail</b>
          <p className="muted small" style={{ marginTop: 6 }}>Un code d’activation a été envoyé à {state?.email || 'votre adresse'}. Saisissez-le ci-dessous (valable 15 minutes) pour activer votre compte.</p></div>
        {devCode && <Notice type="info" title="Mode développement">Aucun e-mail réel n’est envoyé sans configuration SMTP. Code : <b>{devCode}</b></Notice>}
        {err && <Notice type="err">{err}</Notice>}
        {!state?.email && <Field label="Adresse e-mail"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
        <Field label="Code d’activation (6 chiffres)"><input className="input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" style={{ textAlign: 'center', letterSpacing: '.4em' }} /></Field>
        <button className="btn btn-primary btn-block" type="submit">Confirmer l’activation</button>
        <div className="auth-links">
          <button type="button" className="link-btn" onClick={renvoyer}>Renvoyer le code</button>
          <Link to="/inscription">Modifier l’adresse e-mail</Link>
        </div>
      </form>
    </AuthShell>
  );
}
