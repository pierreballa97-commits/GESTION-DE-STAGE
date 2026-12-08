import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { Badge, EmptyRow, PageHead } from '../../components/ui';
import { FILIERE_CODE, FILIERES } from '../../data/mock';
import { fmtDate } from '../../utils';

export default function FileDossiers() {
  const { demandes } = useStage();
  const [q, setQ] = useState('');
  const [filiere, setFiliere] = useState('');
  const [statut, setStatut] = useState('');
  const base = demandes.filter((d) => ['soumise', 'en_controle', 'a_corriger'].includes(d.statut));
  const rows = useMemo(() => base.filter((d) =>
    (!q || `${d.id} ${d.etu.nom} ${d.entreprise}`.toLowerCase().includes(q.toLowerCase())) &&
    (!filiere || d.etu.filiere === filiere) && (!statut || d.statut === statut)
  ).sort((a, b) => (a.soumiseLe || '').localeCompare(b.soumiseLe || '')), [base, q, filiere, statut]);

  return (
    <>
      <PageHead title="Dossiers à traiter" subtitle="Examinez les demandes soumises et prenez une décision motivée." />
      <section className="card">
        <div className="filters">
          <div className="field"><label>Recherche</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence, étudiant ou entreprise…" /></div>
          <div className="field"><label>Filière</label><select className="select" value={filiere} onChange={(e) => setFiliere(e.target.value)}><option value="">Toutes</option>{FILIERES.map((f) => <option key={f} value={f}>{FILIERE_CODE[f]}</option>)}</select></div>
          <div className="field"><label>Statut</label><select className="select" value={statut} onChange={(e) => setStatut(e.target.value)}><option value="">Tous</option><option value="soumise">Soumise</option><option value="en_controle">En contrôle</option><option value="a_corriger">À corriger</option></select></div>
          <div />
          <button className="btn btn-primary" onClick={() => { setQ(''); setFiliere(''); setStatut(''); }}>Réinitialiser</button>
        </div>
      </section>
      <section className="card mt">
        <h2>File de traitement</h2>
        <div className="table-wrap mt">
          <table className="table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Filière / Niveau</th><th>Entreprise</th><th>Date de soumission</th><th>Statut</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow cols={7} />}
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="ref">{d.id}</td><td><b>{d.etu.nom}</b></td><td>Niveau {d.etu.niveau} · {FILIERE_CODE[d.etu.filiere]}</td><td>{d.entreprise}</td>
                  <td>{fmtDate(d.soumiseLe)}</td><td><Badge statut={d.statut} court /></td>
                  <td className="right"><Link to={`/direction/dossiers/${d.id}`} className="small">Examiner →</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted mt">{rows.length} dossier(s) affiché(s).</p>
      </section>
    </>
  );
}
