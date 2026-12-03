import { useEffect, useState } from 'react';
import { useToast } from '../../context/UIContext';
import Icon from '../../components/Icon';
import { Field, Notice, PageHead } from '../../components/ui';
import { api } from '../../api/client';
import { generateKeyPair, hasKey, forgetKey, signingSupported } from '../../crypto/signing';
import { fmtDate } from '../../utils';

const plusUnAn = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); };
const aujourdhui = () => new Date().toISOString().slice(0, 10);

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
    </>
  );
}
