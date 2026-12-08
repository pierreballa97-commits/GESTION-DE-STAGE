import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStage } from '../../context/StageContext';
import { Badge, StatCard, PageHead, EmptyRow } from '../../components/ui';
import { fmtDate } from '../../utils';
import { FILIERE_CODE } from '../../data/mock';

export const mesDemandes = (demandes, user) => demandes.filter((d) => d.etu.matricule === user.matricule);

export default function Dashboard() {
  const { user } = useAuth();
  const { demandes } = useStage();
  const mes = mesDemandes(demandes, user).filter((d) => d.statut !== 'brouillon');
  const enCours = mes.filter((d) => ['soumise', 'en_controle', 'approuvee', 'signee'].includes(d.statut)).length;
  const aCorriger = mes.filter((d) => d.statut === 'a_corriger');
  const publiees = mes.filter((d) => d.statut === 'publiee').length;
  const recentes = [...mes].sort((a, b) => (b.soumiseLe || '').localeCompare(a.soumiseLe || '')).slice(0, 3);
  const action = aCorriger[0];

  return (
    <>
      <PageHead title={`Bonjour, ${user.prenom || user.nom.split(' ')[0]}`} subtitle="Voici le suivi de vos demandes de lettres de recommandation.">
        <Link to="/etudiant/nouvelle-demande" className="btn btn-primary">+ Nouvelle demande</Link>
      </PageHead>
      <div className="grid-4">
        <StatCard icon="arrow" label="Demandes soumises" value={mes.length} hint="Depuis votre inscription" />
        <StatCard icon="clock" label="En cours de traitement" value={enCours} hint="Auprès de la Direction" tone="warn" />
        <StatCard icon="alert" label="À corriger" value={aCorriger.length} hint={aCorriger.length ? 'Une action est attendue' : 'Rien à corriger'} tone="warn" />
        <StatCard icon="check" label="Lettres publiées" value={publiees} hint="Disponibles au téléchargement" tone="ok" />
      </div>
      <div className="grid-main">
        <section className="card">
          <h2>Mes demandes récentes</h2>
          <p className="sub">Les dernières évolutions de vos dossiers</p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Référence / Entreprise</th><th>Soumise le</th><th>Niveau</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {recentes.length === 0 && <EmptyRow cols={5}>Vous n’avez pas encore de demande.</EmptyRow>}
                {recentes.map((d) => (
                  <tr key={d.id}>
                    <td className="ref">{d.id}<small>{d.entreprise}</small></td>
                    <td>{fmtDate(d.soumiseLe)}</td>
                    <td>Niveau {d.etu.niveau} · {FILIERE_CODE[d.etu.filiere]}</td>
                    <td><Badge statut={d.statut} court /></td>
                    <td className="right"><Link to={`/etudiant/demandes/${d.id}`} className="small">Consulter →</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt"><Link to="/etudiant/demandes" className="small">Voir toutes mes demandes →</Link></p>
        </section>
        <aside className="stack">
          <section className="card">
            <h2>Action requise</h2>
            {action ? (
              <div className="stack mt">
                <div><Badge statut="a_corriger" /></div>
                <b>{action.docMotif}</b>
                <p className="muted">{action.motif}</p>
                <Link to={`/etudiant/demandes/${action.id}/correction`} className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>Corriger le dossier</Link>
              </div>
            ) : <p className="muted mt">Aucune action n’est attendue de votre part.</p>}
          </section>
          <section className="card">
            <h2>À retenir</h2>
            <ul className="bullets">
              <li>Une demande correspond à une entreprise destinataire.</li>
              <li>Préparez les 5 pièces avant la soumission : quitus et reçu de la pension, quitus et reçu de la visite médicale, certificat de scolarité.</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
