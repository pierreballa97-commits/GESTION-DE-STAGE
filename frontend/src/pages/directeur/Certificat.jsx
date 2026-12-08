import { useEffect, useState } from 'react';
import { useToast } from '../../context/UIContext';
import Icon from '../../components/Icon';
import { Field, Notice, PageHead } from '../../components/ui';
import { api, apiBlob } from '../../api/client';
import { generateKeyPair, hasKey, forgetKey, signingSupported } from '../../crypto/signing';
import { fmtDate } from '../../utils';

const plusUnAn = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); };
const aujourdhui = () => new Date().toISOString().slice(0, 10);

// Visuel de signature : image de la signature personnelle + image du cachet, apposées sur chaque lettre signée.
function VisuelSignature() {
  const toast = useToast();
  const [etat, setEtat] = useState(null);
  const [prev, setPrev] = useState({});
  const [files, setFiles] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const charger = async () => {
    try {
      const e = await api('/directeur/visuel');
      const next = {};
      for (const t of ['signature', 'cachet']) if (e[t]) next[t] = URL.createObjectURL(await apiBlob(`/directeur/visuel/${t}`));
      setEtat(e);
      setPrev((old) => { Object.values(old).forEach((u) => URL.revokeObjectURL(u)); return next; });
    } catch (e2) { setErr(e2.message); }
  };
  useEffect(() => { charger(); }, []); // eslint-disable-line
  const enregistrer = async () => {
    setErr(''); setBusy(true);
    try {
      const form = new FormData();
      if (files.signature) form.set('signature', files.signature);
      if (files.cachet) form.set('cachet', files.cachet);
      await api('/directeur/visuel', { method: 'POST', form });
      setFiles({}); await charger(); toast('Signature et cachet enregistrés.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const supprimer = async (t) => {
    try { await api(`/directeur/visuel/${t}`, { method: 'DELETE' }); await charger(); toast('Image supprimée.'); } catch (e) { setErr(e.message); }
  };
  const bloc = (t, titre) => (
    <div className="stack">
      <b>{titre}</b>
      <div className="fake-doc" style={{ minHeight: 120, display: 'grid', placeItems: 'center', background: '#fff' }}>
        {prev[t] ? <img src={prev[t]} alt={titre} style={{ maxWidth: '100%', maxHeight: 110 }} /> : <span className="muted small">Aucune image enregistrée</span>}
      </div>
      <input className="input" type="file" accept="image/png,image/jpeg" onChange={(e) => setFiles({ ...files, [t]: e.target.files[0] })} data-testid={`visuel-${t}`} />
      {files[t] && <span className="small muted">Prêt à enregistrer : {files[t].name}</span>}
      {etat?.[t] && <button className="btn btn-danger-outline btn-sm" onClick={() => supprimer(t)}>Supprimer l’image</button>}
    </div>
  );
  return (
    <section className="card" style={{ marginTop: 20 }}>
      <h2>Signature personnelle et cachet</h2>
      <p className="sub">Ces deux images sont apposées sur chaque lettre que vous signez, au-dessus de « Le Directeur / The Director ».</p>
      {etat && !(etat.signature && etat.cachet) && <div style={{ marginBottom: 14 }}><Notice type="warn" title="Visuel incomplet">Sans l’une de ces images, la lettre sera signée numériquement mais sans le visuel correspondant.</Notice></div>}
      <div className="grid-2">{bloc('signature', 'Signature personnelle')}{bloc('cachet', 'Cachet')}</div>
      <div className="mt"><Notice type="info">Utilisez de préférence des images PNG à fond transparent (2 Mo maximum). Elles sont stockées sur le serveur, visibles uniquement par vous. La valeur de la signature repose sur votre clé privée, pas sur ces images.</Notice></div>
      {err && <div className="mt"><Notice type="err">{err}</Notice></div>}
      <div className="row mt-lg"><button className="btn btn-primary" disabled={busy || !(files.signature || files.cachet)} onClick={enregistrer}>Enregistrer les images</button></div>
    </section>
  );
}

export default function Certificat() {
  const toast = useToast();
  const [cert, setCert] = useState(undefined); // undefined = chargement, null = aucun
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ serie: `ENSPD-${aujourdhui().replaceAll('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`, autorite: 'Autorité interne ENSPD (démonstration)', du: aujourdhui(), au: plusUnAn() });
  const [erreur, setErreur] = useState('');
  const [aRevoquer, setARevoquer] = useState(false);

  const charger = () => api('/directeur/certificat').then((r) => setCert(r.certificat)).catch((e) => { setCert(null); setErreur(e.message); });
  useEffect(() => { charger(); }, []);

  // Génère la paire de clés DANS LE NAVIGATEUR ; seule la clé publique est enregistrée sur le serveur.
  const generer = async () => {
    setErreur('');
    try {
      const { privatePem, publicPem } = await generateKeyPair();
      await api('/directeur/certificat', { method: 'POST', body: { serie: f.serie, autorite: f.autorite, validiteDu: f.du, validiteAu: f.au, clePublique: publicPem } });
      const url = URL.createObjectURL(new Blob([privatePem], { type: 'application/x-pem-file' }));
      const a = document.createElement('a'); a.href = url; a.download = `cle-privee-directeur-${f.serie}.pem`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      forgetKey(); setForm(false); await charger();
      toast('Certificat enregistré. Conservez précieusement le fichier de clé privée téléchargé.');
    } catch (e) { setErreur(e.message); }
  };
  const revoquer = async () => {
    try { await api('/directeur/certificat/revoquer', { method: 'POST' }); setARevoquer(false); await charger(); toast('Certificat révoqué.'); }
    catch (e) { toast(e.message); }
  };

  return (
    <>
      <PageHead title="Certificat de signature" subtitle="Gérez votre certificat : seule la clé publique est enregistrée, la clé privée reste chez vous." />
      <div className="grid-main" style={{ gridTemplateColumns: '1fr 360px' }}>
        <section className="card">
          {cert === undefined && <p className="muted">Chargement…</p>}
          {cert === null && !form && <Notice type="warn" title="Aucun certificat enregistré">Vous ne pouvez pas signer tant qu’un certificat n’est pas enregistré.</Notice>}
          {cert && (
            <>
              <div className="row between"><h2>Certificat personnel du signataire</h2><span className={`badge ${cert.valide ? 'tone-ok' : 'tone-err'}`}>{cert.revoque ? 'Révoqué' : cert.valide ? 'Valide' : 'Expiré'}</span></div>
              <div className="row mt-lg"><div className="avatar" style={{ width: 56, height: 56 }}><Icon name="lock" size={22} /></div>
                <div><b style={{ fontSize: 16 }}>Certificat de signature électronique</b><div className="muted">Titulaire : Directeur de l’ENSPD</div></div></div>
              <dl className="kv mt-lg">
                <dt>Émetteur</dt><dd>{cert.autorite}</dd>
                <dt>Numéro de série</dt><dd>{cert.serie}</dd>
                <dt>Valide à partir du</dt><dd>{fmtDate(cert.validiteDu)}</dd>
                <dt>Valide jusqu’au</dt><dd>{fmtDate(cert.validiteAu)}</dd>
                <dt>Usage</dt><dd>Signature de documents PDF</dd>
              </dl>
            </>
          )}
          {erreur && <div className="mt"><Notice type="err">{erreur}</Notice></div>}
          {form && (
            <div className="stack mt-lg">
              <h2>Nouveau certificat</h2>
              {!signingSupported() && <Notice type="err">Ce navigateur n’autorise pas la cryptographie ici (https ou localhost requis).</Notice>}
              <div className="grid-2">
                <Field label="Numéro de série"><input className="input" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })} /></Field>
                <Field label="Autorité de certification"><input className="input" value={f.autorite} onChange={(e) => setF({ ...f, autorite: e.target.value })} /></Field>
                <Field label="Valide du"><input className="input" type="date" value={f.du} onChange={(e) => setF({ ...f, du: e.target.value })} /></Field>
                <Field label="Valide jusqu’au"><input className="input" type="date" value={f.au} onChange={(e) => setF({ ...f, au: e.target.value })} /></Field>
              </div>
              <Notice type="info">Une paire de clés ECDSA P-256 est générée dans votre navigateur. La clé privée est téléchargée sur votre poste (fichier .pem) et n’est jamais transmise. En production, utilisez le certificat d’une autorité reconnue (jeton USB / HSM).</Notice>
              <div className="row"><button className="btn btn-secondary" onClick={() => setForm(false)}>Annuler</button><button className="btn btn-primary" onClick={generer} disabled={!signingSupported()}>Générer les clés et enregistrer</button></div>
            </div>
          )}
          {!form && cert !== undefined && (
            <div className="row mt-lg wrap">
              <button className="btn btn-primary" onClick={() => { setErreur(''); setForm(true); }}>{cert ? 'Remplacer le certificat' : 'Créer mon certificat'}</button>
              {cert && !cert.revoque && (aRevoquer
                ? <><button className="btn btn-danger" onClick={revoquer}>Confirmer la révocation</button><button className="btn btn-secondary" onClick={() => setARevoquer(false)}>Annuler</button></>
                : <button className="btn btn-danger-outline" onClick={() => setARevoquer(true)}>Révoquer</button>)}
            </div>
          )}
        </section>
        <section className="card">
          <h2>Protection de la clé privée</h2>
          <div className={`notice ${hasKey() ? 'ok' : 'info'} mt`}><b>{hasKey() ? 'Clé chargée en mémoire' : 'Aucune clé chargée'}</b>{hasKey() ? 'Elle sera oubliée à la fermeture de l’onglet.' : 'Elle vous sera demandée au moment de signer.'}</div>
          <p className="muted mt small">La clé privée reste sur votre poste. Elle n’est jamais stockée ni copiée sur les serveurs de l’application : le serveur ne reçoit que la signature du document.</p>
          <h3 style={{ fontSize: 14, marginTop: 18 }}>Validation avant chaque signature</h3>
          <ul className="rules mt">{['Contrôle de la période de validité', 'Contrôle de la révocation du certificat', 'Vérification de la signature avec la clé publique', 'Horodatage serveur et empreinte du PDF'].map((x) => <li key={x} className="ok"><span className="c"><Icon name="check" /></span>{x}</li>)}</ul>
        </section>
      </div>
      <VisuelSignature />
    </>
  );
}
