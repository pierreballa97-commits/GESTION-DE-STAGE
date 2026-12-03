import { Link, useParams } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { Badge, Notice, PageHead, Timeline } from '../../components/ui';
import { ETAPES, ETAPE_COURANTE, FILIERE_CODE } from '../../data/mock';
import { useToast } from '../../context/UIContext';
import { downloadBlob, openBlob } from '../../api/client';
import { fmtDateLong, fmtDateTime } from '../../utils';

// Le PDF signé est servi par le backend, uniquement après publication par la Direction.
export function telechargerLettre(d, lettreUrl, toast) {
  return downloadBlob(lettreUrl(d.id), `Lettre-recommandation-${d.id}.pdf`).catch((e) => toast(e.message));
}
const taille = (o) => (o >= 1048576 ? `${(o / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

function etatDoc(d, cle) {
  if (cle === 'lettre') return { publiee: 'Disponible', signee: 'Signée – en attente de publication', approuvee: 'En attente de signature' }[d.statut] || 'Version préremplie';
  if (d.statut === 'a_corriger' && d.docMotif?.toLowerCase().includes(cle === 'quitus' ? 'quitus' : 'certificat')) return 'À corriger';
  return ['approuvee', 'signee', 'publiee'].includes(d.statut) ? 'Validé' : d.statut === 'en_controle' ? 'Contrôle administratif' : 'Reçu';
}

export default function Detail() {
  const { id } = useParams();
  const { demandes, lettreUrl, pieceUrl } = useStage();
  const toast = useToast();
  const d = demandes.find((x) => x.id === id);
  if (!d) return <Notice type="err" title="Demande introuvable">Cette demande n’existe pas. <Link to="/etudiant/demandes">Retour à l’historique</Link></Notice>;
  const dates = { 0: fmtDateTime(d.soumiseLe), 1: fmtDateTime(d.soumiseLe), 3: fmtDateTime(d.approuveeLe), 4: fmtDateTime(d.signeLe), 5: fmtDateTime(d.publieeLe) };

  return (
    <>
      <PageHead title={`Détail de la demande ${d.id}`} subtitle="Suivez les étapes du traitement et consultez les documents associés.">
        {d.statut === 'publiee' && <button className="btn btn-primary" onClick={() => telechargerLettre(d, lettreUrl, toast)}>Télécharger la lettre</button>}
      </PageHead>
      <div className="row wrap" style={{ marginBottom: 18 }}>
        <Badge statut={d.statut} /> <span className="small muted">Soumise le {fmtDateLong(d.soumiseLe)} · {d.entreprise}</span>
      </div>
      {d.statut === 'a_corriger' && (
        <div style={{ marginBottom: 18 }}><Notice type="warn" title={`Action requise : ${d.docMotif}`}>{d.motif} <Link to={`/etudiant/demandes/${d.id}/correction`}>Corriger le dossier →</Link></Notice></div>
      )}
      <div className="grid-eq">
        <section className="card">
          <h2>Progression du dossier</h2>
          <Timeline etapes={ETAPES} courante={ETAPE_COURANTE[d.statut]} dates={dates} warn={d.statut === 'a_corriger'} />
        </section>
        <div className="stack">
          <section className="card">
            <h2>Informations de la demande</h2>
            <dl className="kv mt">
              <dt>Entreprise</dt><dd>{d.entreprise}</dd>
              <dt>Destinataire</dt><dd>{d.destinataire}</dd>
              <dt>Période</dt><dd>{fmtDateLong(d.debut)} – {fmtDateLong(d.fin)}</dd>
              <dt>Durée</dt><dd>{d.duree} semaine(s)</dd>
              <dt>Filière / Niveau</dt><dd>{FILIERE_CODE[d.etu.filiere]} · {d.etu.niveau}</dd>
            </dl>
          </section>
          <section className="card">
            <h2>Documents du dossier</h2>
            {[['lettre', 'Lettre de recommandation', 'Générée par la plateforme · PDF', null], ['quitus', 'Quitus de paiement', null, 'quitus'], ['certificat', 'Certificat de scolarité', null, 'certificat_scolarite']].map(([k, t, m, type]) => {
              const p = type && (d.pieces || []).find((x) => x.type === type);
              return (
                <div className="docrow" key={k}><span className="pdf">PDF</span>
                  <div className="meta"><b>{t}</b><small>{p ? `${p.nom} · ${taille(p.taille)}` : (m || 'Non fourni')}</small></div>
                  {p && <button className="link-btn small" onClick={() => openBlob(pieceUrl(d.id, p.id)).catch((e) => toast(e.message))}>Consulter</button>}
                  <span className="etat">{etatDoc(d, k)}</span></div>
              );
            })}
          </section>
        </div>
      </div>
    </>
  );
}
