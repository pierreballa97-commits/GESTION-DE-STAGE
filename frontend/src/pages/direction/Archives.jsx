import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { EmptyRow, PageHead } from '../../components/ui';
import { fmtDate } from '../../utils';

export default function Archives() {
  const { demandes } = useStage();
  const [q, setQ] = useState('');
  const [dec, setDec] = useState('');
  const rows = demandes.filter((d) => ['publiee', 'refusee'].includes(d.statut) &&
    (!q || `${d.id} ${d.etu.nom} ${d.entreprise}`.toLowerCase().includes(q.toLowerCase())) && (!dec || d.statut === dec));
  return (
    <>
      <PageHead title="Archives des dossiers" subtitle="Consultez les demandes clôturées et les décisions qui y sont associées." />
      <section className="card">
        <div className="filters f3">
          <div className="field"><label>Recherche</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence, étudiant, entreprise…" /></div>
          <div className="field"><label>Année académique</label><select className="select"><option>2026-2027</option></select></div>
          <div className="field"><label>Décision</label><select className="select" value={dec} onChange={(e) => setDec(e.target.value)}><option value="">Toutes</option><option value="publiee">Lettre signée</option><option value="refusee">Refus définitif</option></select></div>
          <button className="btn btn-primary" onClick={() => { setQ(''); setDec(''); }}>Réinitialiser</button>
        </div>
      </section>
      <section className="card mt">
        <h2>Dossiers clôturés</h2>
        <div className="table-wrap mt">
          <table className="table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Entreprise</th><th>Date de clôture</th><th>Décision</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={6} />}
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="ref">{d.id}</td><td><b>{d.etu.nom}</b></td><td>{d.entreprise}</td><td>{fmtDate(d.publieeLe || d.soumiseLe)}</td>
                  <td><span className={`badge tone-${d.statut === 'publiee' ? 'ok' : 'err'}`}>{d.statut === 'publiee' ? 'Lettre signée' : 'Refus définitif'}</span></td>
                  <td className="right">{d.statut === 'publiee' ? <Link to={`/verification/${d.id}`} className="small">Consulter →</Link> : <span className="muted small">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">Les dossiers archivés sont conservés pour la traçabilité de l’établissement.</p>
      </section>
    </>
  );
}
