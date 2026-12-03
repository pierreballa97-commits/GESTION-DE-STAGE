import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { Badge, Notice, PageHead } from '../../components/ui';

export default function Correction() {
  const { id } = useParams();
  const { demandes, resubmit } = useStage();
  const toast = useToast();
  const navigate = useNavigate();
  const [fichier, setFichier] = useState(null);
  const [busy, setBusy] = useState(false);
  const d = demandes.find((x) => x.id === id);
  if (!d || d.statut !== 'a_corriger') return <Notice type="info" title="Aucune correction attendue">Ce dossier n’est pas à corriger. <Link to={`/etudiant/demandes/${id}`}>Voir le suivi</Link></Notice>;

  return (
    <>
      <PageHead title="Corriger ma demande" subtitle="La Direction a retourné le dossier pour une correction ciblée ; les versions précédentes sont conservées." />
      <div style={{ marginBottom: 18 }}><Notice type="warn" title={`Action requise : ${d.docMotif}`}>Retour de la Direction sur {d.id}.</Notice></div>
      <div className="grid-main">
        <section className="card">
          <h2>Correction demandée</h2>
          <p className="sub">Document concerné</p>
          <div className="docrow"><span className="pdf">PDF</span><div className="meta"><b>{d.docMotif}</b><small>Transmise le {new Date(d.soumiseLe).toLocaleDateString('fr-FR')}</small></div><Badge statut="a_corriger" /></div>
          <p className="bold mt-lg">Commentaire de la Direction</p>
          <p className="muted mt">{d.motif}</p>
          <p className="bold mt-lg">Nouvel envoi</p>
          <label className={`dropzone ${fichier ? 'ok' : ''}`} style={{ marginTop: 8 }}>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" hidden onChange={(e) => e.target.files[0] && setFichier(e.target.files[0])} />
            {fichier ? <>✓ {fichier.name}<small>Cliquez pour remplacer</small></> : <>+ Ajouter / remplacer le fichier<small>PDF, JPG ou PNG · 5 Mo maximum</small></>}
          </label>
        </section>
        <section className="card">
          <h2>Historique des versions</h2>
          <div className="docrow"><span className="pdf">V1</span><div className="meta"><b>Version 1</b><small>Transmise initialement</small></div><span className="badge tone-err">Refusée</span></div>
          <div className="docrow"><span className="pdf">V2</span><div className="meta"><b>Version 2</b><small>{fichier ? fichier.name : 'En attente de votre envoi'}</small></div><span className={`badge ${fichier ? 'tone-ok' : 'tone-neutral'}`}>{fichier ? 'Prête' : 'À envoyer'}</span></div>
          <div className="mt-lg stack">
            <Notice type="info">Après resoumission, le dossier repasse en contrôle administratif.</Notice>
            <div className="row">
              <button className="btn btn-secondary" onClick={() => toast('Brouillon de correction enregistré.')}>Enregistrer</button>
              <button className="btn btn-primary" disabled={(!fichier && d.docCode !== 'autre') || busy} onClick={async () => {
                setBusy(true);
                try { await resubmit(d.id, fichier); toast('Dossier renvoyé à la Direction.'); navigate(`/etudiant/demandes/${d.id}`); }
                catch (e) { toast(e.message); setBusy(false); }
              }}>Resoumettre le dossier</button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
