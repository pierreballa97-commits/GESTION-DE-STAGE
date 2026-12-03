import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useStage } from '../../context/StageContext';
import { api } from '../../api/client';
import { EmptyRow, PageHead, StatCard } from '../../components/ui';
import { fmtDate, fmtDateLong } from '../../utils';

export default function Dashboard() {
  const { demandes } = useStage();
  const [cert, setCert] = useState(null);
  useEffect(() => { api('/directeur/certificat').then((r) => setCert(r.certificat)).catch(() => {}); }, []);
  const aSigner = demandes.filter((d) => d.statut === 'approuvee');
  const signees = demandes.filter((d) => ['signee', 'publiee'].includes(d.statut)).length;
  return (
    <>
      <PageHead title="Espace du Directeur" subtitle="Supervisez les dossiers approuvés et les opérations de signature.">
        <Link to="/directeur/certificat" className="btn btn-secondary">Certificat de signature</Link>
      </PageHead>
      <div className="grid-4">
        <StatCard icon="clock" label="À signer" value={aSigner.length} hint="Dossiers approuvés" />
        <StatCard icon="check" label="Signées au total" value={signees} hint="Depuis l’ouverture" tone="ok" />
        <StatCard icon="shield" label="Certificat" value={!cert ? 'Absent' : cert.valide ? 'Valide' : cert.revoque ? 'Révoqué' : 'Expiré'} hint={cert ? `Expire le ${fmtDate(cert.validiteAu)}` : 'À enregistrer pour signer'} tone={cert?.valide ? 'ok' : 'warn'} />
        <StatCard icon="alert" label="Alertes sécurité" value={0} hint="Aucune anomalie détectée" tone="ok" />
      </div>
      <div className="grid-main">
        <section className="card">
          <h2>Demandes en attente de signature</h2>
          <div className="table-wrap mt">
            <table className="table">
              <thead><tr><th>Référence</th><th>Étudiant</th><th>Entreprise</th><th>Approuvée le</th><th /></tr></thead>
              <tbody>
                {aSigner.length === 0 && <EmptyRow cols={5}>Aucun dossier en attente de signature.</EmptyRow>}
                {aSigner.map((d) => (
                  <tr key={d.id}><td className="ref">{d.id}</td><td><b>{d.etu.nom}</b></td><td>{d.entreprise}</td><td>{fmtDate(d.approuveeLe || d.soumiseLe)}</td>
                    <td className="right"><Link to={`/directeur/signatures/${d.id}`} className="small">Examiner →</Link></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt"><Link to="/directeur/signatures" className="small">Voir la file de signatures →</Link></p>
        </section>
        <section className="card">
          <h2>État du certificat</h2>
          <div className="mt"><span className={`badge ${cert?.valide ? 'tone-ok' : 'tone-warn'}`}>{!cert ? 'Aucun certificat' : cert.valide ? 'Certificat valide' : 'Certificat à renouveler'}</span></div>
          <dl className="kv mt" style={{ gridTemplateColumns: '1fr' }}>
            <div><dt className="small">Autorité</dt><dd>{cert?.autorite || '—'}</dd></div>
            <div><dt className="small">Valide jusqu’au</dt><dd>{cert ? fmtDateLong(cert.validiteAu) : '—'}</dd></div>
            <div><dt className="small">N° de série</dt><dd>{cert?.serie || '—'}</dd></div>
          </dl>
          <p className="mt"><Link to="/directeur/certificat" className="small">Voir le certificat →</Link></p>
        </section>
      </div>
    </>
  );
}
