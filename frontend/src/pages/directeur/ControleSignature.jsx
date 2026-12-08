import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { Badge, Field, Modal, Notice, PageHead } from '../../components/ui';
import LetterPreview from '../../components/LetterPreview';
import { openBlob } from '../../api/client';
import { forgetKey, hasKey, importPrivateKey, signDigest, signingSupported } from '../../crypto/signing';
import { fmtDate } from '../../utils';

export default function ControleSignature() {
  const { id } = useParams();
  const { demandes, sign, prepareSignature, brouillonUrl } = useStage();
  const toast = useToast();
  const navigate = useNavigate();
  const d = demandes.find((x) => x.id === id);
  const [prep, setPrep] = useState(null);     // digest + certificat renvoyés par le serveur
  const [erreur, setErreur] = useState('');
  const [modal, setModal] = useState(false);
  const [cle, setCle] = useState(hasKey());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!d || d.statut !== 'approuvee') return;
    prepareSignature(d.id).then(setPrep).catch((e) => setErreur(e.message));
  }, [d?.id, d?.statut]); // eslint-disable-line

  if (!d) return <Notice type="err" title="Dossier introuvable"><Link to="/directeur/signatures">Retour</Link></Notice>;
  if (d.statut !== 'approuvee') return <Notice type="info" title="Ce dossier n’est pas à signer">Statut actuel : {d.statut}. <Link to="/directeur/signatures">Retour à la file</Link></Notice>;
  const c = prep?.certificat;

  const chargerCle = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { await importPrivateKey(await f.text()); setCle(true); setMsg(''); } catch (er) { setMsg(er.message); }
  };
  const finir = async (signature) => {
    setBusy(true);
    try { await sign(d.id, signature); setModal(false); navigate(`/directeur/signatures/${d.id}/terminee`); }
    catch (e) { setMsg(e.message); setBusy(false); }
  };
  // Signature calculée dans le navigateur : seule la signature du digest part vers le serveur
  const confirmer = async () => {
    try { await finir(await signDigest(prep.digest)); } catch (e) { setMsg(e.message); }
  };

  return (
    <>
      <PageHead title="Contrôle final avant signature" subtitle="Contrôlez le document, le certificat et l’empreinte avant de déclencher la signature.">
        <Badge statut="approuvee" />
      </PageHead>
      {prep?.visuel && !(prep.visuel.signature && prep.visuel.cachet) && <div style={{ marginBottom: 18 }}><Notice type="warn" title="Signature personnelle ou cachet manquant">La lettre sera signée sans {!prep.visuel.signature && !prep.visuel.cachet ? 'votre signature personnelle ni votre cachet' : !prep.visuel.signature ? 'votre signature personnelle' : 'votre cachet'}. <Link to="/directeur/certificat">Les ajouter →</Link></Notice></div>}
      {erreur && <div style={{ marginBottom: 18 }}><Notice type="err" title="Signature impossible pour le moment">{erreur} <Link to="/directeur/certificat">Gérer mon certificat →</Link></Notice></div>}
      <div className="grid-eq">
        <section className="card"><h2>Document à signer</h2><p className="sub">{d.id} · {d.etu.nom} · {d.entreprise}</p><LetterPreview demande={d} />
          <button className="btn btn-secondary btn-sm mt" disabled={!prep} onClick={() => openBlob(brouillonUrl(d.id)).catch((e) => toast(e.message))}>Ouvrir le PDF exact à signer ↗</button></section>
        <section className="card">
          <h2>Identité et certificat du signataire</h2>
          <div className="row mt"><div className="avatar">D</div><div><b>Directeur de l’ENSPD</b><div className="small muted">Titulaire du certificat de signature</div></div>
            {c && <span className={`badge ${c.valide ? 'tone-ok' : 'tone-err'}`} style={{ marginLeft: 'auto' }}>{c.valide ? 'Valide' : 'Invalide'}</span>}</div>
          <dl className="kv mt-lg">
            <dt>Autorité de certification</dt><dd>{c?.autorite || '—'}</dd>
            <dt>N° de série</dt><dd>{c?.serie || '—'}</dd>
            <dt>Validité</dt><dd>{c ? `${fmtDate(c.validiteDu)} → ${fmtDate(c.validiteAu)}` : '—'}</dd>
            <dt>Usage</dt><dd>Signature de documents PDF</dd>
          </dl>
          <div className="mt-lg"><div className="small bold">Empreinte SHA-256 du PDF à signer</div><div className="hashbox mt">{prep?.digest || '…'}</div></div>
          <div className="mt"><Notice type="info">La clé privée reste sur votre poste : la signature est calculée dans votre navigateur et seule la signature est envoyée. La plateforme ne stocke jamais la clé privée.</Notice></div>
          <div className="row mt-lg" style={{ justifyContent: 'flex-end' }}>
            <Link to="/directeur/signatures" className="btn btn-secondary">Annuler</Link>
            <button className="btn btn-primary" disabled={!prep} onClick={() => { setMsg(''); setModal(true); }}>Signer le PDF avec certificat</button>
          </div>
        </section>
      </div>
      {modal && (
        <Modal title="Autoriser la signature" subtitle="Chargez votre clé privée (fichier .pem) : elle est utilisée localement, jamais envoyée." onClose={() => setModal(false)}
          actions={<><button className="btn btn-secondary" onClick={() => setModal(false)}>Annuler</button>
            <button className="btn btn-primary" disabled={!cle || busy} onClick={confirmer}>Signer</button></>}>
          <div className="stack">
            {!signingSupported() && <Notice type="err">Ce navigateur n’autorise pas la cryptographie ici (https ou localhost requis).</Notice>}
            {cle
              ? <Notice type="ok" title="Clé privée chargée en mémoire">Elle sera oubliée à la fermeture de l’onglet. <button className="link-btn small" onClick={() => { forgetKey(); setCle(false); }}>Retirer</button></Notice>
              : <Field label="Clé privée du Directeur (.pem, PKCS#8)" hint="Générée depuis « Certificat de signature »."><input className="input" type="file" accept=".pem,.key,.txt" onChange={chargerCle} data-testid="cle-privee" /></Field>}
            {msg && <Notice type="err">{msg}</Notice>}
            {prep?.demoSigningDisponible && (
              <div><div className="small muted">Mode démonstration du serveur activé :</div>
                <button className="btn btn-secondary btn-sm mt" disabled={busy} onClick={() => finir(null)}>Signer avec la clé de démonstration du serveur</button></div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
