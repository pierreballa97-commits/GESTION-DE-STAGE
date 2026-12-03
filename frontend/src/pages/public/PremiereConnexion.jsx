import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import Icon from '../../components/Icon';
import { Field, Notice, PasswordInput } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';

const REGLES = [
  ['8 caractères minimum', (p) => p.length >= 8],
  ['Une majuscule et une minuscule', (p) => /[A-Z]/.test(p) && /[a-z]/.test(p)],
  ['Un chiffre', (p) => /\d/.test(p)],
  ['Un caractère spécial', (p) => /[^A-Za-z0-9]/.test(p)],
];

export default function PremiereConnexion() {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const { applySession } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token');
  const [invite, setInvite] = useState(null);
  const [erreur, setErreur] = useState('');
  const valide = REGLES.every(([, t]) => t(p1)) && p1 === p2;

  useEffect(() => {
    if (!token) return setErreur('Lien d’invitation manquant. Utilisez le lien personnel reçu du Directeur.');
    api(`/auth/invitation/${encodeURIComponent(token)}`).then(setInvite).catch((e) => setErreur(e.message));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (!valide || !invite) return;
    try {
      applySession(await api(`/auth/invitation/${encodeURIComponent(token)}`, { method: 'POST', body: { password: p1 } }));
      navigate('/direction');
    } catch (er) { setErreur(er.message); }
  };

  return (
    <AuthShell eyebrow="Accès administratif" headline={<>Activez votre accès<br />Direction</>} lead="Votre compte a été créé par le Directeur de l’ENSPD. Définissez votre mot de passe personnel pour activer votre premier accès à l’espace Direction." photo="photo-direction.jpg" protect="Aucun mot de passe provisoire n’est envoyé en clair.">
      <div className="eyebrow-dark">Première connexion</div>
      <h2>Créer votre mot de passe</h2>
      <p className="muted">Compte Direction · activation par invitation</p>
      <form className="auth-card stack" onSubmit={submit}>
        {erreur && <Notice type="err">{erreur}</Notice>}
        <Field label="Adresse e-mail institutionnelle"><input className="input" readOnly value={invite?.email || ''} /></Field>
        <Field label="Nouveau mot de passe"><PasswordInput value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirmer le mot de passe" error={p2 && p1 !== p2 ? 'Les mots de passe ne correspondent pas' : ''}><PasswordInput value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" /></Field>
        <div>
          <b className="small">Votre mot de passe doit contenir :</b>
          <ul className="rules">
            {REGLES.map(([l, t]) => <li key={l} className={t(p1) ? 'ok' : ''}><span className="c">{t(p1) && <Icon name="check" />}</span>{l}</li>)}
          </ul>
        </div>
        <button className="btn btn-primary btn-block" type="submit" disabled={!valide || !invite}>Activer mon compte et accéder à l’espace Direction</button>
        <p className="small muted" style={{ textAlign: 'center' }}>Ce lien d’invitation est temporaire et à usage unique.</p>
      </form>
    </AuthShell>
  );
}
