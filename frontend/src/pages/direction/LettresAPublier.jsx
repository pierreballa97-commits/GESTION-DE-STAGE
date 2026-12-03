import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { EmptyRow, PageHead } from '../../components/ui';
import { fmtDate, fmtDateTime } from '../../utils';

export default function LettresAPublier() {
  const { demandes } = useStage();
  const [q, setQ] = useState('');
  const aSigner = demandes.filter((d) => d.statut === 'approuvee').length;
  const rows = demandes.filter((d) => d.statut === 'signee' && (!q || `${d.id} ${d.etu.nom} ${d.entreprise}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.signeLe || '').localeCompare(a.signeLe || ''));

  return (
    <>
      <PageHead title="Lettres à publier" subtitle="Les PDF signés par le Directeur sont à vérifier puis à publier pour l’étudiant." />
      <section className="card">
        <div className="row between wrap">
          <div><b>{rows.length} lettre(s) signée(s) en attente de publication</b><p className="small muted">{aSigner} dossier(s) approuvé(s) attendent encore la signature du Directeur.</p></div>
          <input className="input" style={{ maxWidth: 300 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une référence…" />
        </div>
        <div className="table-wrap mt">
          <table className="table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Entreprise</th><th>Signée le</th><th>Contrôle</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={6}>Aucune lettre en attente de publication.</EmptyRow>}
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="ref">{d.id}</td><td><b>{d.etu.nom}</b></td><td>{d.entreprise}</td><td>{fmtDateTime(d.signeLe)}</td>
                  <td><span className="badge tone-info">Signature PAdES</span></td>
                  <td className="right"><Link to={`/direction/lettres/${d.id}`} className="btn btn-secondary btn-sm">Vérifier →</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">La lettre n’est téléchargeable par l’étudiant qu’après publication. {fmtDate(new Date().toISOString())}</p>
      </section>
    </>
  );
}
