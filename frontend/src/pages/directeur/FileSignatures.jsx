import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { Badge, EmptyRow, PageHead } from '../../components/ui';
import { fmtDate } from '../../utils';

export default function FileSignatures() {
  const { demandes } = useStage();
  const [q, setQ] = useState('');
  const rows = demandes.filter((d) => d.statut === 'approuvee' && (!q || `${d.id} ${d.etu.nom} ${d.entreprise}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHead title="Dossiers approuvés – à signer" subtitle="Seuls les dossiers approuvés par la Direction peuvent être signés." />
      <section className="card">
        <div className="row between wrap"><h2>File officielle de signature</h2>
          <input className="input" style={{ maxWidth: 300 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" /></div>
        <div className="table-wrap mt">
          <table className="table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Entreprise</th><th>Approuvée le</th><th>Contrôle</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={6}>Aucun dossier en attente de signature.</EmptyRow>}
              {rows.map((d) => (
                <tr key={d.id}><td className="ref">{d.id}</td><td><b>{d.etu.nom}</b></td><td>{d.entreprise}</td><td>{fmtDate(d.approuveeLe || d.soumiseLe)}</td>
                  <td><Badge statut="approuvee" court /></td>
                  <td className="right"><Link to={`/directeur/signatures/${d.id}`} className="btn btn-secondary btn-sm">Examiner &amp; signer →</Link></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">La signature n’est pas modifiable : le PDF signé est transmis à la Direction pour vérification et publication.</p>
      </section>
    </>
  );
}
