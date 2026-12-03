import { useState } from 'react';
import { useStage } from '../../context/StageContext';
import { EmptyRow, PageHead } from '../../components/ui';
import { fmtDateTime } from '../../utils';

export default function Journal() {
  const { journal } = useStage();
  const [role, setRole] = useState('');
  const [action, setAction] = useState('');
  const actions = [...new Set(journal.map((j) => j.action))];
  const rows = journal.filter((j) => (!role || j.role === role) && (!action || j.action === action)).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <PageHead title="Journal d’audit et de traçabilité" subtitle="Historique horodaté des opérations sensibles effectuées sur la plateforme." />
      <section className="card">
        <div className="filters f3">
          <div className="field"><label>Rôle</label><select className="select" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Tous</option>{['Étudiant', 'Direction', 'Directeur'].map((r) => <option key={r}>{r}</option>)}</select></div>
          <div className="field"><label>Action</label><select className="select" value={action} onChange={(e) => setAction(e.target.value)}><option value="">Toutes</option>{actions.map((a) => <option key={a}>{a}</option>)}</select></div>
          <div /><button className="btn btn-primary" onClick={() => { setRole(''); setAction(''); }}>Réinitialiser</button>
        </div>
      </section>
      <section className="card mt">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date / heure</th><th>Utilisateur</th><th>Rôle</th><th>Action</th><th>Référence</th><th>Détail</th></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={6} />}
              {rows.map((j) => (
                <tr key={j.id}><td>{fmtDateTime(j.date)}</td><td><b>{j.utilisateur}</b></td><td>{j.role}</td><td className="txt-info bold">{j.action}</td><td className="ref">{j.reference}</td><td className="muted">{j.detail}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">Les événements du journal sont protégés contre toute modification par les utilisateurs.</p>
      </section>
    </>
  );
}
