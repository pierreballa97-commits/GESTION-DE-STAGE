import { useState } from 'react';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { PageHead } from '../../components/ui';
import { fmtDateTime } from '../../utils';

export default function Etudiants() {
  const { etudiants, setEtudiantArchive } = useStage();
  const toast = useToast();
  const [q, setQ] = useState('');
  const list = etudiants.filter((e) => !q || e.nom.toLowerCase().includes(q.toLowerCase()) || e.matricule.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Étudiants" subtitle="Consultez les comptes étudiants et archivez ceux qui ne sont plus concernés." />
      <section className="card">
        <input className="input" placeholder="Rechercher..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Matricule</th><th>Nom</th><th>E-mail</th><th>Filière</th><th>Niveau</th><th>Inscription</th><th>Archive</th><th /></tr></thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.matricule} className={e.archive ? 'row-archived' : ''}>
                  <td>{e.matricule}</td><td><b>{e.nom}</b></td><td>{e.email}</td><td>{e.filiere}</td><td>{e.niveau}</td>
                  <td>{e.dateInscription ? fmtDateTime(e.dateInscription) : '—'}</td>
                  <td>{e.archive ? 'Archivé' : '—'}</td>
                  <td className="right">
                    <button className="link-btn small" onClick={() => setEtudiantArchive(e.matricule, !e.archive).catch((err) => toast(err.message))}>
                      {e.archive ? 'Désarchiver' : 'Archiver'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
