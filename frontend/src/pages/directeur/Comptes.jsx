import { useState } from 'react';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { Field, Modal, Notice, PageHead } from '../../components/ui';
import { fmtDateTime } from '../../utils';

const LIB = { actif: ['Actif', 'ok'], invite: ['Invitation envoyée', 'info'], desactive: ['Désactivé', 'neutral'] };

export default function Comptes() {
  const { comptes, createCompte, setCompteStatut, setCompteArchive } = useStage();
  const toast = useToast();
  const [modal, setModal] = useState(false);
  const [f, setF] = useState({ nom: '', email: '', service: 'Service des stages' });
  const [lien, setLien] = useState(null);
  const [cree, setCree] = useState(false);
  const [erreur, setErreur] = useState('');
  const valide = f.nom.trim() && /^\S+@enspd-udo\.cm$/i.test(f.email);

  const creer = async () => {
    setErreur('');
    try {
      // Le backend génère un lien individuel, temporaire et à usage unique, envoyé par e-mail
      const r = await createCompte(f);
      setLien(r.lien); setCree(true);
    } catch (e) { setErreur(e.message); }
  };
  const fermer = () => { setModal(false); setLien(null); setCree(false); setErreur(''); setF({ nom: '', email: '', service: 'Service des stages' }); };
  const statut = (c, s) => setCompteStatut(c.id, s).catch((e) => toast(e.message));
  const archiver = (c) => setCompteArchive(c.id, !c.archive).catch((e) => toast(e.message));

  return (
    <>
      <PageHead title="Gestion des comptes de la Direction" subtitle="Créez et gérez les accès du personnel habilité au contrôle administratif.">
        <button className="btn btn-primary" onClick={() => setModal(true)}>+ Créer un compte</button>
      </PageHead>
      <section className="card">
        <h2>Comptes administratifs</h2>
        <p className="sub">{comptes.length} compte(s) · {comptes.filter((c) => c.statut === 'actif').length} actif(s)</p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nom complet</th><th>E-mail institutionnel</th><th>Service</th><th>Dernière connexion</th><th>Statut</th><th>Archive</th><th /></tr></thead>
            <tbody>
              {comptes.map((c) => (
                <tr key={c.id} className={c.archive ? 'row-archived' : ''}><td><b>{c.nom}</b></td><td>{c.email}</td><td>{c.service}</td><td>{c.derniere ? fmtDateTime(c.derniere) : '—'}</td>
                  <td><span className={`badge tone-${LIB[c.statut][1]}`}>{LIB[c.statut][0]}</span></td>
                  <td>{c.archive ? 'Archivé' : '—'}</td>
                  <td className="right" style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                    {c.statut === 'desactive'
                      ? <button className="link-btn small" style={{ fontSize: "1.1rem" }} title="Réactiver" onClick={() => statut(c, 'actif')}>↻</button>
                      : <button className="link-btn small txt-err" style={{ fontSize: "1.1rem" }} title="Désactiver" onClick={() => statut(c, 'desactive')}>⊘</button>}
                    <button className="link-btn small" style={{ fontSize: "1.1rem" }} title={c.archive ? 'Désarchiver' : 'Archiver'} onClick={() => archiver(c)}>{c.archive ? '↩' : '📦'}</button>
                  </td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">Les comptes Direction ne sont jamais créés par inscription libre : seul le Directeur peut les inviter.</p>
      </section>
      {modal && (
        <Modal title="Créer un compte Direction" subtitle="Une invitation individuelle, temporaire et à usage unique permettra à l’agent de définir son propre mot de passe." onClose={fermer}
          actions={cree ? <button className="btn btn-primary" onClick={fermer}>Terminer</button> : <><button className="btn btn-secondary" onClick={fermer}>Annuler</button><button className="btn btn-primary" disabled={!valide} onClick={creer}>Créer et inviter</button></>}>
          {cree ? (
            <div className="stack">
              <Notice type="ok" title="Compte créé">Aucun mot de passe provisoire n’est envoyé. Un lien d’invitation personnel (72 h, usage unique) a été envoyé à {f.email}.</Notice>
              {lien && <><div className="small muted">Mode développement (aucun SMTP configuré) :</div><div className="hashbox">{lien}</div>
                <button className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => { navigator.clipboard?.writeText(lien); toast('Lien copié.'); }}>Copier le lien</button></>}
            </div>
          ) : (
            <div className="stack">
              {erreur && <Notice type="err">{erreur}</Notice>}
              <Field label="Nom complet" required><input className="input" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Field>
              <Field label="E-mail institutionnel" required hint="Format attendu : prenom.nom@enspd-udo.cm"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
              <Field label="Service"><select className="select" value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })}><option>Service des stages</option><option>Scolarité</option><option>Secrétariat</option></select></Field>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
