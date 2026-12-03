import { Link, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Badge } from '../../components/ui';
import { useStage } from '../../context/StageContext';

export default function Confirmation() {
  const { id } = useParams();
  const { demandes } = useStage();
  const d = demandes.find((x) => x.id === id);
  return (
    <>
      <div className="page-head"><div><h1>Demande transmise</h1><p>Votre dossier a été enregistré et transmis à la Direction.</p></div></div>
      <section className="card center-card">
        <div className="big-check"><Icon name="check" /></div>
        <h2 style={{ fontSize: 22 }}>Votre demande a bien été soumise</h2>
        <p className="muted mt">Référence de suivi</p>
        <p className="bold txt-info" style={{ fontSize: 24 }}>{id}</p>
        {d && <p className="mt">Entreprise : <b>{d.entreprise}</b></p>}
        <div className="mt"><Badge statut="soumise" /></div>
        <div style={{ borderTop: '1px solid #edf2f7', margin: '22px 0', paddingTop: 18 }}>
          <span className="small muted">Prochaine étape</span>
          <p className="bold" style={{ fontSize: 16 }}>Contrôle administratif par la Direction</p>
          <p className="muted small mt">Vous serez notifié à chaque changement de statut de votre dossier.</p>
        </div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link to={`/etudiant/demandes/${id}`} className="btn btn-primary">Voir le suivi du dossier</Link>
          <Link to="/etudiant" className="btn btn-secondary">Retour au tableau</Link>
        </div>
      </section>
    </>
  );
}
