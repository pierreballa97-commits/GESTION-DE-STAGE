import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/UIContext';
import { Field, Modal, PageHead, PasswordInput } from '../../components/ui';
import { ANNEE } from '../../data/mock';
import { initiales } from '../../utils';
import { api } from '../../api/client';

export default function Profil() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState(user.email);
  const [tel, setTel] = useState(user.tel || '');
  const [modal, setModal] = useState(false);
  const [p, setP] = useState({ cur: '', a: '', b: '' });

  return (
    <>
      <PageHead title="Mon profil" subtitle="Consultez et mettez à jour vos coordonnées personnelles." />
      <div className="grid-main" style={{ gridTemplateColumns: '300px 1fr' }}>
        <section className="card" style={{ textAlign: 'center' }}>
          <div className="avatar" style={{ width: 84, height: 84, fontSize: 26, margin: '0 auto 12px' }}>{initiales(user.nom)}</div>
          <h2>{user.nom}</h2>
          <p className="muted">Étudiant(e) · niveau {user.niveau}</p>
          <div className="mt"><span className="badge tone-ok">Compte actif</span></div>
          <dl className="kv mt-lg" style={{ gridTemplateColumns: '1fr', textAlign: 'left' }}>
            <div><dt className="small">Matricule</dt><dd>{user.matricule}</dd></div>
            <div><dt className="small">Année académique</dt><dd>{ANNEE}</dd></div>
          </dl>
        </section>
        <div className="stack">
          <section className="card">
            <h2>Coordonnées personnelles</h2>
            <div className="grid-2 mt">
              <Field label="Adresse e-mail" hint="Identifiant de connexion, non modifiable"><input className="input" type="email" value={email} readOnly /></Field>
              <Field label="Téléphone"><input className="input" value={tel} onChange={(e) => setTel(e.target.value)} /></Field>
            </div>
            <h2 className="mt-lg">Informations académiques</h2>
            <p className="sub">Données verrouillées après vérification par l’administration.</p>
            <div className="grid-2">
              <Field label="Filière"><input className="input" readOnly value={user.filiere} /></Field>
              <Field label="Niveau"><input className="input" readOnly value={`Niveau ${user.niveau}`} /></Field>
            </div>
            <div className="row between mt-lg">
              <button className="link-btn" onClick={() => setModal(true)}>Modifier le mot de passe</button>
              <button className="btn btn-primary" onClick={async () => {
                try { const r = await api('/auth/moi', { method: 'PATCH', body: { telephone: tel || undefined } }); updateUser(r.user); toast('Profil enregistré.'); }
                catch (e) { toast(e.message); }
              }}>Enregistrer</button>
            </div>
          </section>
        </div>
      </div>
      {modal && (
        <Modal title="Modifier le mot de passe" onClose={() => setModal(false)}
          actions={<><button className="btn btn-secondary" onClick={() => setModal(false)}>Annuler</button>
            <button className="btn btn-primary" disabled={!p.cur || p.a.length < 8 || p.a !== p.b} onClick={async () => {
              try { await api('/auth/moi/mot-de-passe', { method: 'POST', body: { actuel: p.cur, nouveau: p.a } }); setModal(false); setP({ cur: '', a: '', b: '' }); toast('Mot de passe modifié.'); }
              catch (e) { toast(e.message); }
            }}>Valider</button></>}>
          <div className="stack">
            <Field label="Mot de passe actuel"><PasswordInput value={p.cur} onChange={(e) => setP({ ...p, cur: e.target.value })} /></Field>
            <Field label="Nouveau mot de passe" hint="8 caractères minimum, avec une lettre et un chiffre"><PasswordInput value={p.a} onChange={(e) => setP({ ...p, a: e.target.value })} /></Field>
            <Field label="Confirmer" error={p.b && p.a !== p.b ? 'Les mots de passe ne correspondent pas' : ''}><PasswordInput value={p.b} onChange={(e) => setP({ ...p, b: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
