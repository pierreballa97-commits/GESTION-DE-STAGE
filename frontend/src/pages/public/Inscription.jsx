import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '../../components/AuthShell';
import { Field, PasswordInput, Notice } from '../../components/ui';
import { FILIERES, NIVEAUX } from '../../data/mock';
import { api } from '../../api/client';

const VIDE = { matricule: '', email: '', nom: '', prenom: '', filiere: '', niveau: '', sexe: '', tel: '', pwd: '' };

export default function Inscription() {
  const navigate = useNavigate();
  const [f, setF] = useState(VIDE);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const x = {};
    if (!/^\d{2}G\d{5}$/i.test(f.matricule.trim())) x.matricule = 'Format attendu : année d’entrée + G + 5 chiffres (ex. 23G00587)';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) x.email = 'Adresse e-mail invalide';
    if (!f.nom.trim()) x.nom = 'Champ obligatoire';
    if (!f.prenom.trim()) x.prenom = 'Champ obligatoire';
    if (!f.filiere) x.filiere = 'Sélectionnez votre filière';
    if (!f.niveau) x.niveau = 'Sélectionnez votre niveau';
    if (!f.sexe) x.sexe = 'Indiquez Masculin ou Féminin';
    if (f.pwd.length < 8 || !/[A-Za-z]/.test(f.pwd) || !/\d/.test(f.pwd)) x.pwd = '8 caractères minimum, avec au moins une lettre et un chiffre';
    if (!ok) x.ok = 'Vous devez accepter le traitement de vos données';
    setErr(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    try {
      const r = await api('/auth/inscription', { method: 'POST', body: {
        matricule: f.matricule.trim().toUpperCase(), nom: f.nom.trim(), prenom: f.prenom.trim(), email: f.email.trim(), password: f.pwd,
        filiere: f.filiere, niveau: f.niveau, sexe: f.sexe, consentement: ok, telephone: f.tel.trim() || undefined } });
      navigate('/activation', { state: { ...f, devCode: r.devCode } });
    } catch (er) {
      setErr({ api: er.message });
    } finally { setBusy(false); }
  };

  return (
    <AuthShell eyebrow="Espace étudiant" headline="Gestion de stage" lead="Un espace unique pour préparer, déposer et suivre votre demande de lettre de recommandation de stage académique." protect="Préparez votre quitus et votre certificat de scolarité.">
      <div className="eyebrow-dark">Espace étudiant</div>
      <h2>Créer mon compte étudiant</h2>
      <p className="muted">Les champs avec * sont obligatoires.</p>
      <form className="auth-card stack" onSubmit={submit} noValidate>
        <div className="grid-2">
          <Field label="Matricule ENSPD" required error={err.matricule}><input className="input" value={f.matricule} onChange={set('matricule')} placeholder="23G00587" /></Field>
          <Field label="Adresse e-mail" required error={err.email}><input className="input" type="email" value={f.email} onChange={set('email')} placeholder="prenom.nom@exemple.com" /></Field>
          <Field label="Nom" required error={err.nom}><input className="input" value={f.nom} onChange={set('nom')} placeholder="Votre nom" /></Field>
          <Field label="Prénom" required error={err.prenom}><input className="input" value={f.prenom} onChange={set('prenom')} placeholder="Votre prénom" /></Field>
          <Field label="Filière / Promotion" required error={err.filiere}>
            <select className="select" value={f.filiere} onChange={set('filiere')}><option value="">Sélectionnez votre filière</option>{FILIERES.map((x) => <option key={x}>{x}</option>)}</select>
          </Field>
          <Field label="Niveau" required error={err.niveau}>
            <select className="select" value={f.niveau} onChange={set('niveau')}><option value="">Sélectionnez votre niveau</option>{NIVEAUX.map((x) => <option key={x} value={x}>Niveau {x}</option>)}</select>
          </Field>
          <Field label="Sexe" required error={err.sexe}>
            <select className="select" value={f.sexe} onChange={set('sexe')}><option value="">Sélectionnez</option><option value="M">Masculin</option><option value="F">Féminin</option></select>
          </Field>
          <Field label="Téléphone"><input className="input" value={f.tel} onChange={set('tel')} placeholder="+237 XXX XXX XXX" /></Field>
          <Field label="Mot de passe" required error={err.pwd}><PasswordInput value={f.pwd} onChange={set('pwd')} placeholder="Créer un mot de passe" invalid={!!err.pwd} /></Field>
        </div>
        <label className="checkbox"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />J’accepte le traitement de mes données dans le cadre de ma demande de stage.</label>
        {err.ok && <Notice type="err">{err.ok}</Notice>}
        {err.api && <Notice type="err">{err.api}</Notice>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte'}</button>
        <div className="auth-links"><span>Déjà inscrit ? <Link to="/connexion">Se connecter</Link></span></div>
      </form>
    </AuthShell>
  );
}
