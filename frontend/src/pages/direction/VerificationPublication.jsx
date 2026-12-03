import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import Icon from '../../components/Icon';
import { Badge, Notice, PageHead } from '../../components/ui';
import LetterPreview from '../../components/LetterPreview';
import { fmtDateTime } from '../../utils';

export default function VerificationPublication() {
  const { id } = useParams();
  const { demandes, publish, verifySignature } = useStage();
  const toast = useToast();
  const navigate = useNavigate();
  const d = demandes.find((x) => x.id === id);
  const [res, setRes] = useState(null);   // résultat réel renvoyé par le serveur
  const [etape, setEtape] = useState(0);  // 0 = non lancée, 1..n = affichage progressif, n+1 = terminée
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);
  if (!d) return <Notice type="err" title="Lettre introuvable"><Link to="/direction/lettres">Retour</Link></Notice>;

  const lancer = async () => {
    try {
      clearInterval(timer.current);
      const r = await verifySignature(d.id);
      setRes(r); setEtape(1);
      let i = 1;
      timer.current = setInterval(() => { i += 1; setEtape(i); if (i > r.checks.length) clearInterval(timer.current); }, 350);
    } catch (e) { toast(e.message); }
  };
  const n = res?.checks.length || 0;
  const fini = !!res && etape > n;
  const publiable = fini && res.ok && d.statut === 'signee';

  return (
    <>
      <PageHead title="Vérification et publication" subtitle="Contrôlez la signature cryptographique du PDF avant de le mettre à disposition de l’étudiant.">
        <Badge statut={d.statut} />
      </PageHead>
      <div className="card row between wrap" style={{ marginBottom: 20 }}>
        <div><b>{d.id}</b> · {d.etu.nom}</div><div className="muted">{d.entreprise} · signée le {fmtDateTime(d.signeLe)}</div>
      </div>
      <div className="grid-eq">
        <section className="card"><h2>Document PDF signé</h2><p className="sub">Version finale signée par le Directeur (aperçu de mise en page).</p><LetterPreview demande={d} signee /></section>
        <div className="stack">
          <section className="card">
            <div className="row between"><div><h2>Résultat de la vérification</h2><p className="sub">Contrôles exécutés par le serveur sur le PDF signé stocké.</p></div>
              <button className="btn btn-secondary btn-sm" onClick={lancer} disabled={!!res && !fini}>{fini ? 'Relancer' : 'Lancer la vérification'}</button></div>
            <div className="checks">
              {(res?.checks || [{ code: 'a', libelle: 'Intégrité du PDF' }, { code: 'b', libelle: 'Signature cryptographique' }, { code: 'c', libelle: 'Certificat valide à la date de signature' }, { code: 'd', libelle: 'Chaîne de confiance' }, { code: 'e', libelle: 'Certificat non révoqué' }, { code: 'f', libelle: 'Horodatage' }]).map((c, i) => {
                const montre = !!res && etape > i + 1; const enCours = !!res && etape === i + 1;
                return (
                  <div className="it" key={c.code}>
                    <span className={`ic tone-${montre ? (c.ok ? 'ok' : 'err') : 'neutral'}`} style={{ width: 22, height: 22, borderRadius: '50%', display: 'grid', placeItems: 'center' }}>{montre && <Icon name={c.ok ? 'check' : 'x'} size={12} />}</span>
                    <span>{c.libelle}{montre && c.detail ? <small className="muted" style={{ display: 'block' }}>{c.detail}</small> : null}</span>
                    <span className={`st ${montre ? (c.ok ? 'txt-ok' : 'txt-err') : 'muted'}`}>{montre ? (c.ok ? 'Conforme' : 'ÉCHEC') : enCours ? 'Vérification…' : 'En attente'}</span>
                  </div>
                );
              })}
            </div>
            {fini && !res.ok && <div className="mt"><Notice type="err" title="Vérification en échec">Au moins un contrôle a échoué : la publication est bloquée. Signalez l’anomalie au Directeur.</Notice></div>}
            {fini && <div className="mt"><div className="small muted">Empreinte SHA-256 du PDF signé</div><div className="hashbox">{res.sha256}</div></div>}
          </section>
          <section className="card">
            <h2>Publication pour l’étudiant</h2>
            <p className="sub">Une fois publiée, la lettre devient téléchargeable et {d.etu.nom} est notifié(e).</p>
            <div className="row between wrap">
              <button className="link-btn" onClick={() => toast('Anomalie signalée : consignée au journal lors de la vérification.')}>Signaler une anomalie</button>
              <button className="btn btn-primary" disabled={!publiable || busy} onClick={async () => {
                setBusy(true);
                try { await publish(d.id); toast('Lettre publiée : l’étudiant peut la télécharger.'); navigate('/direction/lettres'); }
                catch (e) { toast(e.message); setBusy(false); }
              }}>Publier la lettre</button>
            </div>
            {!fini && <p className="small muted mt">Lancez la vérification pour activer la publication.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
