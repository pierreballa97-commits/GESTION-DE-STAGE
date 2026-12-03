import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { Badge, Field, Modal, Notice, PageHead } from '../../components/ui';
import LetterPreview from '../../components/LetterPreview';
import PieceViewer from '../../components/PieceViewer';
import { FILIERE_CODE } from '../../data/mock';
import { fmtDateLong, fmtDate } from '../../utils';

const DOCS = ['Certificat de scolarité', 'Quitus de paiement', 'Informations de la demande'];

export default function Instruction() {
  const { id } = useParams();
  const { demandes, startControl, approve, returnForCorrection, pieceUrl } = useStage();
  const toast = useToast();
  const navigate = useNavigate();
  const d = demandes.find((x) => x.id === id);
  const [onglet, setOnglet] = useState('lettre');
  const [checks, setChecks] = useState({ lettre: false, quitus: false, certificat: false });
  const [modal, setModal] = useState(false);
  const [doc, setDoc] = useState(DOCS[0]);
  const [motif, setMotif] = useState('');
  const [confirme, setConfirme] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (d?.statut === 'soumise') startControl(id).catch(() => {}); }, [id]); // eslint-disable-line

  if (!d) return <Notice type="err" title="Dossier introuvable"><Link to="/direction/dossiers">Retour à la file</Link></Notice>;
  const modifiable = ['soumise', 'en_controle'].includes(d.statut);
  const tout = Object.values(checks).every(Boolean);

  return (
    <>
      <PageHead title={`Instruction du dossier ${d.id}`} subtitle="Vérifiez la cohérence des informations et la conformité des justificatifs.">
        <Badge statut={d.statut} />
      </PageHead>
      <div className="grid-3col">
        <section className="card">
          <h2>Identité et stage</h2>
          <dl className="kv mt" style={{ gridTemplateColumns: '1fr' }}>
            {[['Étudiant', d.etu.nom], ['Matricule', d.etu.matricule], ['Filière / Niveau', `${FILIERE_CODE[d.etu.filiere]} · ${d.etu.niveau}`], ['Entreprise', d.entreprise], ['Période', `${fmtDate(d.debut)} – ${fmtDate(d.fin)}`], ['Durée', `${d.duree} semaine(s)`], ['Mission', d.mission || '—']].map(([k, v]) => (
              <div key={k}><dt className="small">{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        </section>
        <section className="card">
          <h2>Pièces pour le contrôle</h2>
          <div className="tabs mt">
            {[['lettre', 'Lettre générée'], ['quitus', 'Quitus'], ['certificat', 'Certificat']].map(([k, l]) => <button key={k} className={onglet === k ? 'active' : ''} onClick={() => setOnglet(k)}>{l}</button>)}
          </div>
          {onglet === 'lettre' ? <LetterPreview demande={d} /> : (
            (() => {
            const p = (d.pieces || []).find((x) => x.type === (onglet === 'quitus' ? 'quitus' : 'certificat_scolarite'));
            return p ? <PieceViewer path={pieceUrl(d.id, p.id)} nom={p.nom} /> : <div className="fake-doc"><div>Pièce non fournie.</div></div>;
          })()
          )}
        </section>
        <aside className="stack">
          <section className="card">
            <h2>Résultat du contrôle</h2>
            {modifiable ? (
              <div className="stack mt">
                <b className="small">Contrôle de conformité</b>
                <label className="checkbox"><input type="checkbox" checked={checks.lettre} onChange={(e) => setChecks({ ...checks, lettre: e.target.checked })} />Lettre générée cohérente</label>
                <label className="checkbox"><input type="checkbox" checked={checks.quitus} onChange={(e) => setChecks({ ...checks, quitus: e.target.checked })} />Quitus de paiement lisible et valide</label>
                <label className="checkbox"><input type="checkbox" checked={checks.certificat} onChange={(e) => setChecks({ ...checks, certificat: e.target.checked })} />Certificat de scolarité présent</label>
                <button className="btn btn-success btn-block" disabled={!tout || busy} onClick={async () => {
                  setBusy(true);
                  try { await approve(d.id); toast('Dossier approuvé et transmis au Directeur.'); navigate('/direction/dossiers'); }
                  catch (e) { toast(e.message); setBusy(false); }
                }}>Approuver le dossier</button>
                <button className="btn btn-danger-outline btn-block" onClick={() => setModal(true)}>Retourner pour correction</button>
                <p className="small muted">Cochez les trois contrôles pour activer l’approbation.</p>
              </div>
            ) : (
              <div className="mt stack"><Notice type="info">Ce dossier n’est plus modifiable par la Direction ({d.statut === 'a_corriger' ? 'en attente de correction par l’étudiant' : 'déjà traité'}).</Notice></div>
            )}
          </section>
        </aside>
      </div>

      {modal && (
        <Modal title="Retourner le dossier pour correction" subtitle="La décision est enregistrée et l’étudiant sera notifié avec le motif." onClose={() => setModal(false)}
          actions={<><button className="btn btn-secondary" onClick={() => setModal(false)}>Annuler</button>
            <button className="btn btn-danger" disabled={motif.trim().length < 10 || !confirme || busy}
              onClick={async () => {
                setBusy(true);
                try { await returnForCorrection(d.id, doc, motif.trim()); setModal(false); toast('Dossier retourné à l’étudiant.'); navigate('/direction/dossiers'); }
                catch (e) { toast(e.message); setBusy(false); }
              }}>Confirmer le retour</button></>}>
          <div className="stack">
            <Field label="Document concerné"><select className="select" value={doc} onChange={(e) => setDoc(e.target.value)}>{DOCS.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Motif de correction" required hint="Soyez précis : l’étudiant verra ce message tel quel." error={motif && motif.trim().length < 10 ? '10 caractères minimum' : ''}>
              <textarea className="textarea" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. : le certificat transmis est incomplet ou illisible." />
            </Field>
            <label className="checkbox"><input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} />Je confirme que ce retour est justifié et que le motif est exact.</label>
          </div>
        </Modal>
      )}
    </>
  );
}
