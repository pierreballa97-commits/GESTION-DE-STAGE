import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStage } from '../../context/StageContext';
import { Badge, EmptyRow, PageHead } from '../../components/ui';
import { mesDemandes } from './Dashboard';
import { STATUTS, ANNEE } from '../../data/mock';
import { fmtDate } from '../../utils';
import { telechargerLettre } from './Detail';
import { useToast } from '../../context/UIContext';

export default function Historique() {
  const { user } = useAuth();
  const { demandes, lettreUrl } = useStage();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [statut, setStatut] = useState('');
  const mes = mesDemandes(demandes, user);
  const rows = useMemo(() => mes.filter((d) =>
    (!q || `${d.id} ${d.entreprise}`.toLowerCase().includes(q.toLowerCase())) && (!statut || d.statut === statut)), [mes, q, statut]);

  return (
    <>
      <PageHead title="Historique de mes demandes" subtitle="Retrouvez vos demandes, vos statuts et vos lettres publiées." />
      <section className="card">
        <div className="filters f3">
          <div className="field"><label>Rechercher une demande</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence ou entreprise…" /></div>
          <div className="field"><label>Année académique</label><select className="select" defaultValue={ANNEE}><option>{ANNEE}</option></select></div>
          <div className="field"><label>Statut</label>
            <select className="select" value={statut} onChange={(e) => setStatut(e.target.value)}><option value="">Tous les statuts</option>{Object.entries(STATUTS).map(([k, s]) => <option key={k} value={k}>{s.court}</option>)}</select></div>
          <button className="btn btn-primary" onClick={() => { setQ(''); setStatut(''); }}>Réinitialiser</button>
        </div>
      </section>
      <section className="card mt">
        <h2>Toutes mes demandes</h2>
        <div className="table-wrap mt">
          <table className="table">
            <thead><tr><th>Référence</th><th>Entreprise</th><th>Date</th><th>Année</th><th>Statut</th><th>Action</th></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={6} />}
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="ref">{d.id}</td><td>{d.entreprise}</td><td>{fmtDate(d.soumiseLe)}</td><td>{ANNEE}</td>
                  <td><Badge statut={d.statut} court /></td>
                  <td>
                    {d.statut === 'a_corriger' ? <Link to={`/etudiant/demandes/${d.id}/correction`}>Corriger →</Link>
                      : d.statut === 'publiee' ? <button className="link-btn" onClick={() => telechargerLettre(d, lettreUrl, toast)}>Télécharger</button>
                      : <Link to={`/etudiant/demandes/${d.id}`}>Consulter →</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">{rows.length} demande(s) affichée(s).</p>
      </section>
    </>
  );
}
