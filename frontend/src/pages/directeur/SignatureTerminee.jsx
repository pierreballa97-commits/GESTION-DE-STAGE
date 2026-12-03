import { Link, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Notice, PageHead } from '../../components/ui';
import LetterPreview from '../../components/LetterPreview';
import { useStage } from '../../context/StageContext';
import { fmtDateTime } from '../../utils';

export default function SignatureTerminee() {
  const { id } = useParams();
  const { demandes } = useStage();
  const d = demandes.find((x) => x.id === id);
  if (!d || !d.signeLe) return <Notice type="err" title="Signature introuvable"><Link to="/directeur/signatures">Retour</Link></Notice>;
  return (
    <>
      <PageHead title="Signature effectuée · publication en attente" subtitle="La signature n’est plus modifiable : le dossier est transmis à la Direction pour vérification et publication." />
      <div className="grid-main" style={{ gridTemplateColumns: '1fr 300px' }}>
        <section className="card center-card" style={{ maxWidth: 'none', margin: 0 }}>
          <div className="big-check"><Icon name="check" /></div>
          <h2 style={{ fontSize: 22 }}>Document signé avec succès</h2>
          <p className="muted mt">{d.id} · {d.etu.nom}</p>
          <div className="mt"><span className="badge tone-ok">Signature cryptographique valide</span></div>
          <dl className="kv mt-lg" style={{ textAlign: 'left' }}>
            <dt>Signataire</dt><dd>Directeur de l’ENSPD</dd>
            <dt>Certificat</dt><dd>{d.certificat?.autorite} · série {d.certificat?.serie}</dd>
            <dt>Horodatage</dt><dd>{fmtDateTime(d.signeLe)}</dd>
            <dt>Format de signature</dt><dd>PDF signé · signature détachée (type PAdES simplifié)</dd>
            <dt>Contrôle</dt><dd className="txt-ok">Intégrité du document confirmée</dd>
          </dl>
          <div className="row mt-lg" style={{ justifyContent: 'center' }}>
            <Link to="/directeur/historique" className="btn btn-primary">Consulter la preuve</Link>
            <Link to="/directeur/signatures" className="btn btn-secondary">Dossier suivant</Link>
          </div>
          <p className="small txt-info mt">La Direction a été notifiée. L’étudiant n’aura accès au PDF qu’après publication.</p>
        </section>
        <section className="card"><h2>Aperçu du résultat</h2><div className="mt"><LetterPreview demande={d} signee compact /></div>
          <p className="small muted mt">Référence unique<br /><b className="txt-info">{d.id}</b></p></section>
      </div>
    </>
  );
}
