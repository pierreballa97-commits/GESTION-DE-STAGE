import { Link } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { Badge, PageHead, StatCard } from '../../components/ui';
import { downloadFile, toCSV, fmtDateTime } from '../../utils';
import { STATUTS } from '../../data/mock';

export default function Dashboard() {
  const { demandes } = useStage();
  const n = (...s) => demandes.filter((d) => s.includes(d.statut)).length;
  const barres = [
    ['Soumis', n('soumise'), 'var(--bleu)'], ['En contrôle', n('en_controle'), 'var(--bleu-sec)'],
    ['À corriger', n('a_corriger'), 'var(--alerte)'], ['Signées à publier', n('signee'), 'var(--succes)'],
  ];
  const max = Math.max(1, ...barres.map((b) => b[1]));
  const urgents = demandes.filter((d) => ['soumise', 'en_controle'].includes(d.statut)).sort((a, b) => a.soumiseLe.localeCompare(b.soumiseLe)).slice(0, 3);

  const exporter = () => downloadFile('rapport-dossiers.csv', toCSV([
    ['Référence', 'Étudiant', 'Entreprise', 'Statut', 'Soumise le'],
    ...demandes.map((d) => [d.id, d.etu.nom, d.entreprise, STATUTS[d.statut].label, fmtDateTime(d.soumiseLe)]),
  ]), 'text/csv');

  return (
    <>
      <PageHead title="Vue d’ensemble" subtitle="Appréciez la file des dernières transmises par les étudiants.">
        <button className="btn btn-secondary" onClick={exporter}>Exporter le rapport</button>
      </PageHead>
      <div className="grid-4">
        <StatCard icon="arrow" label="À prendre en charge" value={n('soumise')} hint="Dossiers reçus" />
        <StatCard icon="clock" label="En cours de contrôle" value={n('en_controle')} hint="Examen en cours" tone="warn" />
        <StatCard icon="alert" label="À corriger" value={n('a_corriger')} hint="Retournés aux étudiants" tone="warn" />
        <StatCard icon="check" label="Signées à publier" value={n('signee')} hint="Après signature du Directeur" tone="ok" />
      </div>
      <div className="grid-main">
        <section className="card">
          <h2>Activité des dossiers</h2>
          <p className="sub">Répartition actuelle · année académique 2026-2027</p>
          {barres.map(([l, v, c]) => (
            <div className="bar-row" key={l}><span>{l}</span><div className="bar"><i style={{ width: `${(v / max) * 100}%`, background: c }} /></div><b>{v}</b></div>
          ))}
        </section>
        <section className="card">
          <h2>Dossiers urgents</h2>
          <p className="sub">Les plus anciens à traiter</p>
          {urgents.length === 0 && <p className="empty">Aucun dossier en attente.</p>}
          {urgents.map((d) => (
            <div className="list-item" key={d.id} style={{ alignItems: 'center' }}>
              <div style={{ flex: 1 }}><Link to={`/direction/dossiers/${d.id}`}>{d.id}</Link><div className="small muted">{d.etu.nom} · {d.entreprise}</div></div>
              <Badge statut={d.statut} court />
            </div>
          ))}
          <p className="mt"><Link to="/direction/dossiers" className="small">Voir la file de traitement →</Link></p>
        </section>
      </div>
    </>
  );
}
