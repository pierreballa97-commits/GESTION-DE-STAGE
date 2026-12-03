import { useState } from 'react';
import { useStage } from '../../context/StageContext';
import { EmptyRow, PageHead } from '../../components/ui';
import { downloadFile, fmtDateTime, toCSV } from '../../utils';

export default function Historique() {
  const { demandes } = useStage();
  const [q, setQ] = useState('');
  const rows = demandes.filter((d) => d.signeLe && (!q || `${d.id} ${d.etu.nom} ${d.entreprise}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.signeLe.localeCompare(a.signeLe));
  const exporter = () => downloadFile('journal-signatures.csv', toCSV([
    ['Référence', 'Étudiant', 'Entreprise', 'Date de signature', 'Certificat', 'Vérification'],
    ...rows.map((d) => [d.id, d.etu.nom, d.entreprise, fmtDateTime(d.signeLe), d.certificat?.serie || '—', 'Valide']),
  ]), 'text/csv');
  return (
    <>
      <PageHead title="Historique des signatures" subtitle="Consultez les documents signés, les certificats utilisés et les preuves de vérification.">
        <button className="btn btn-primary" onClick={exporter}>Exporter le journal</button>
      </PageHead>
      <section className="card">
        <div className="field" style={{ maxWidth: 360 }}><label>Rechercher</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence, étudiant, entreprise…" /></div>
        <div className="table-wrap mt">
          <table className="table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Entreprise</th><th>Date de signature</th><th>Certificat</th><th>Vérification</th></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={6} />}
              {rows.map((d) => (
                <tr key={d.id}><td className="ref">{d.id}</td><td><b>{d.etu.nom}</b></td><td>{d.entreprise}</td><td>{fmtDateTime(d.signeLe)}</td>
                  <td className="small">{d.certificat?.serie || '—'}</td><td><span className="badge tone-ok">Valide</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">Chaque signature est conservée avec la référence, le certificat et le processus de vérification.</p>
      </section>
    </>
  );
}
