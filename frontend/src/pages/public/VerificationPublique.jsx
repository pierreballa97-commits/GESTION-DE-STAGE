import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Field } from '../../components/ui';
import { api } from '../../api/client';
import { fmtDateLong } from '../../utils';

export default function VerificationPublique() {
  const { ref } = useParams();
  const navigate = useNavigate();
  const [saisie, setSaisie] = useState(ref || '');
  const [etat, setEtat] = useState('idle'); // idle | loading | ok | none | altered
  const [d, setD] = useState(null);
  const [controle, setControle] = useState(null);

  useEffect(() => {
    setD(null);
    if (!ref) return setEtat('idle');
    setEtat('loading');
    api(`/verification/${encodeURIComponent(ref)}`)
      .then((r) => { setD(r); setEtat(r.authentique ? 'ok' : 'altered'); })
      .catch(() => setEtat('none'));
  }, [ref]);

  // Contrôle d'un fichier PDF présenté par un tiers (employeur) : comparaison d'empreinte SHA-256
  const verifierFichier = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const form = new FormData(); form.set('fichier', f);
    try { setControle(await api('/verification', { method: 'POST', form })); } catch (er) { setControle({ erreur: er.message }); }
  };

  return (
    <div style={{ minHeight: '100vh' }}>
      <header className="public-top">
        <div className="logo"><img src="/assets/logo.png" alt="Logo Polytech ENSPD" /><div><b>ENSPD · POLYTECH DOUALA</b><span>ÉCOLE NATIONALE SUPÉRIEURE POLYTECHNIQUE DE DOUALA</span></div></div>
        <a href="https://www.univ-douala.com" target="_blank" rel="noreferrer" className="small">Site institutionnel ENSPD ↗</a>
      </header>
      <div className="public-body">
        <h1>Vérification d’une lettre de recommandation</h1>
        <p>Contrôle public de la référence et de la signature cryptographique.</p>
        <form className="card row" style={{ alignItems: 'flex-end', textAlign: 'left' }} onSubmit={(e) => { e.preventDefault(); if (saisie.trim()) navigate(`/verification/${saisie.trim()}`); }}>
          <div style={{ flex: 1 }}><Field label="Référence du dossier"><input className="input" value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="STG-2026-00000" /></Field></div>
          <button className="btn btn-primary" type="submit">Vérifier</button>
        </form>

        {ref && etat === 'loading' && <p className="muted mt-lg">Vérification en cours…</p>}
        {ref && etat !== 'loading' && (
          <div className="card result mt-lg">
            {etat === 'altered' ? (
              <div style={{ textAlign: 'center' }}>
                <div className="big-check tone-err"><Icon name="x" /></div>
                <h2>Document non conforme</h2>
                <p className="muted mt">{d?.message}</p>
              </div>
            ) : d ? (
              <>
                <div className="head">
                  <div className="big-check"><Icon name="check" /></div>
                  <h2>Lettre publiée et authentifiée</h2>
                  <span className="badge tone-ok">Signature valide</span>
                </div>
                <dl className="kv">
                  <dt>Référence</dt><dd>{d.reference}</dd>
                  <dt>Établissement</dt><dd>ENSPD · Polytech Douala</dd>
                  <dt>Date de signature</dt><dd>{fmtDateLong(d.dateSignature)}</dd>
                  <dt>Signataire</dt><dd>{d.signataire}</dd>
                  <dt>Publication</dt><dd className="txt-ok">Publiée par la Direction</dd>
                  <dt>Intégrité du PDF</dt><dd>Empreinte SHA-256 conforme<div className="small muted" style={{ fontWeight: 500, wordBreak: 'break-all' }}>{d.sha256}</div></dd>
                </dl>
                <p className="small muted mt-lg">Cette page ne révèle pas les justificatifs ni les données personnelles du demandeur.</p>
              </>
            ) : (
              <div style={{ textAlign: 'center' }}>
                <div className="big-check tone-err"><Icon name="x" /></div>
                <h2>Aucune lettre publiée pour cette référence</h2>
                <p className="muted mt">Vérifiez la référence saisie. Seules les lettres publiées par la Direction peuvent être authentifiées.</p>
              </div>
            )}
          </div>
        )}
        <div className="card mt-lg" style={{ textAlign: 'left' }}>
          <b>Contrôler un fichier PDF reçu</b>
          <p className="small muted mt">Téléversez la lettre reçue : son empreinte est comparée aux lettres publiées (aucune donnée personnelle n’est affichée).</p>
          <input className="input mt" type="file" accept=".pdf" onChange={verifierFichier} />
          {controle && (controle.erreur
            ? <p className="txt-err small mt">{controle.erreur}</p>
            : controle.authentique
              ? <p className="txt-ok mt"><b>Document authentique</b> · référence {controle.reference}</p>
              : <p className="txt-err mt"><b>Ce document ne correspond à aucune lettre publiée.</b></p>)}
        </div>
        <p className="small muted mt-lg">En cas de doute, contactez le secrétariat de l’ENSPD · contact@enspd-udo.cm</p>
        <p className="small mt"><Link to="/connexion">Retour à la plateforme</Link></p>
      </div>
    </div>
  );
}
