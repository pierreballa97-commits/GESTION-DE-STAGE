import { Fragment, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { Field, Notice, PageHead } from '../../components/ui';
import Icon from '../../components/Icon';
import LetterPreview from '../../components/LetterPreview';
import { ANNEE } from '../../data/mock';
import { duree, fmtDateLong } from '../../utils';
import { PIECES, PIECE_TYPES } from '../../pieces';

const ETAPES = ['Informations', 'Lettre & justificatifs', 'Récapitulatif'];
const VIDE = { entreprise: '', destinataire: 'Monsieur le Directeur Général', adresse: '', contact: '', debut: '', fin: '', mission: '' };

function Upload({ label, fichier, onPick }) {
  return (
    <div>
      <b className="small">{label} *</b>
      <label className={`dropzone mt ${fichier ? 'ok' : ''}`} style={{ marginTop: 6 }}>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" hidden onChange={(e) => e.target.files[0] && onPick(e.target.files[0])} />
        {fichier ? <>✓ {fichier.name}<small>{Math.max(1, Math.round(fichier.size / 1024))} Ko · cliquez pour remplacer</small></> : <>+ Ajouter le fichier<small>PDF, JPG ou PNG · 5 Mo maximum</small></>}
      </label>
    </div>
  );
}

export default function NouvelleDemande() {
  const { user } = useAuth();
  const { saveDemande } = useStage();
  const toast = useToast();
  const navigate = useNavigate();
  const [etape, setEtape] = useState(0);
  const [f, setF] = useState(VIDE);
  const [errs, setErrs] = useState({});
  const [pieces, setPieces] = useState({});
  const [certifie, setCertifie] = useState(false);
  const [draftId, setDraftId] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const dur = duree(f.debut, f.fin);

  const valider1 = () => {
    const x = {};
    if (!f.entreprise.trim()) x.entreprise = 'Indiquez l’entreprise d’accueil';
    if (!f.destinataire.trim()) x.destinataire = 'Indiquez le destinataire';
    if (!f.adresse.trim()) x.adresse = 'Indiquez l’adresse de l’entreprise';
    if (!f.debut) x.debut = 'Date requise';
    if (!f.fin) x.fin = 'Date requise';
    else if (f.debut && !dur) x.fin = 'La date de fin doit suivre la date de début';
    setErrs(x);
    return !Object.keys(x).length;
  };
  const donnees = () => ({ ...f, emailEntreprise: '', duree: dur?.semaines || 1 });
  const fichiers = () => pieces;
  const brouillon = async () => {
    if (!valider1()) { setEtape(0); return toast('Complétez les informations du stage (entreprise, adresse, dates) pour enregistrer un brouillon.'); }
    setBusy(true);
    try { setDraftId(await saveDemande(donnees(), fichiers(), 'brouillon', draftId)); toast('Brouillon enregistré.'); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const suivant = () => {
    if (etape === 0 && !valider1()) return;
    if (etape === 1 && !PIECE_TYPES.every((t) => pieces[t])) return setErrs({ pieces: 'Joignez les 5 pièces : quitus et reçu de la pension, quitus et reçu de la visite médicale, certificat de scolarité.' });
    setErrs({}); setEtape(etape + 1);
  };
  const soumettre = async () => {
    setBusy(true);
    try {
      const id = await saveDemande(donnees(), fichiers(), 'soumise', draftId);
      navigate(`/etudiant/confirmation/${id}`);
    } catch (e) { toast(e.message); setBusy(false); }
  };
  const apercu = { id: 'STG-2026-XXXXX', etu: user, entreprise: f.entreprise || '…', destinataire: f.destinataire, adresse: f.adresse || '…', debut: f.debut, fin: f.fin, duree: dur?.semaines };

  return (
    <>
      <PageHead title="Nouvelle demande de recommandation" subtitle="Complétez les informations du stage. Vos informations académiques sont déjà vérifiées." />
      <div className="stepper">
        {ETAPES.map((e, i) => (
          <div key={e} className={`st ${i === etape ? 'active' : i < etape ? 'done' : ''}`}>
            <span className="n">{i < etape ? <Icon name="check" /> : i + 1}</span>{e}
          </div>
        ))}
      </div>

      {etape === 0 && (
        <div className="grid-main">
          <section className="card">
            <div className="row between"><h2>Informations de l’étudiant</h2><span className="badge tone-ok">Vérifié</span></div>
            <div className="grid-2 mt">
              <Field label="Nom d’étudiant"><input className="input" readOnly value={user.nom} /></Field>
              <Field label="Matricule"><input className="input" readOnly value={user.matricule} /></Field>
              <Field label="Filière"><input className="input" readOnly value={user.filiere} /></Field>
              <Field label="Niveau / Année académique"><input className="input" readOnly value={`Niveau ${user.niveau} · ${ANNEE}`} /></Field>
            </div>
            <h2 className="mt-lg">Informations relatives au stage</h2>
            <div className="grid-2 mt">
              <Field label="Entreprise d’accueil" required error={errs.entreprise}><input className="input" value={f.entreprise} onChange={set('entreprise')} placeholder="Ex. : TechNova Cameroun" /></Field>
              <Field label="Destinataire de la lettre" required error={errs.destinataire}><input className="input" value={f.destinataire} onChange={set('destinataire')} /></Field>
              <Field label="Adresse de l’entreprise" required error={errs.adresse}><input className="input" value={f.adresse} onChange={set('adresse')} placeholder="Ville, quartier, adresse" /></Field>
              <Field label="Service / contact (facultatif)"><input className="input" value={f.contact} onChange={set('contact')} placeholder="Direction des ressources humaines" /></Field>
            </div>
          </section>
          <section className="card">
            <h2>Période et contenu du stage</h2>
            <div className="stack mt">
              <Field label="Date de début" required error={errs.debut}><input className="input" type="date" value={f.debut} onChange={set('debut')} /></Field>
              <Field label="Date de fin" required error={errs.fin}><input className="input" type="date" value={f.fin} onChange={set('fin')} /></Field>
              <Field label="Durée calculée"><input className="input" readOnly value={dur ? `${dur.semaines} semaines · ${dur.jours} jours` : '—'} /></Field>
              <Field label="Sujet / mission principale" hint="Facultatif · transmis à la Direction (non repris dans la lettre officielle)"><textarea className="textarea" value={f.mission} onChange={set('mission')} placeholder="Décrivez brièvement la mission prévue." /></Field>
            </div>
          </section>
        </div>
      )}

      {etape === 1 && (
        <div className="grid-eq">
          <section className="card">
            <h2>Aperçu de la lettre générée</h2>
            <p className="sub">Générée par la plateforme à partir de vos données. Elle sera signée après approbation.</p>
            <LetterPreview demande={apercu} />
          </section>
          <section className="card">
            <h2>Pièces justificatives</h2>
            <p className="sub">Joignez les cinq documents obligatoires (PDF, JPG ou PNG, 5 Mo maximum chacun).</p>
            <div className="stack">
              {PIECES.map((x) => <Upload key={x.type} label={x.libelle} fichier={pieces[x.type]} onPick={(file) => setPieces((o) => ({ ...o, [x.type]: file }))} />)}
              {errs.pieces && <Notice type="err">{errs.pieces}</Notice>}
              <Notice type="info">La lettre est générée par la plateforme : vous n’avez pas à la téléverser.</Notice>
            </div>
          </section>
        </div>
      )}

      {etape === 2 && (
        <section className="card" style={{ maxWidth: 760 }}>
          <h2>Récapitulatif avant soumission</h2>
          <dl className="kv mt">
            <dt>Étudiant</dt><dd>{user.nom} · {user.matricule}</dd>
            <dt>Filière / Niveau</dt><dd>{user.filiere} · niveau {user.niveau}</dd>
            <dt>Entreprise</dt><dd>{f.entreprise}</dd>
            <dt>Destinataire</dt><dd>{f.destinataire}</dd>
            <dt>Adresse</dt><dd>{f.adresse}</dd>
            <dt>Période</dt><dd>{fmtDateLong(f.debut)} – {fmtDateLong(f.fin)} ({dur?.semaines} semaines)</dd>
            {PIECES.map((x) => <Fragment key={x.type}><dt>{x.libelle}</dt><dd>{pieces[x.type]?.name}</dd></Fragment>)}
          </dl>
          <label className="checkbox mt-lg"><input type="checkbox" checked={certifie} onChange={(e) => setCertifie(e.target.checked)} />Je certifie l’exactitude des informations et l’authenticité des documents transmis.</label>
        </section>
      )}

      <div className="row between mt-lg wrap">
        <div className="row">
          {etape > 0 ? <button className="btn btn-secondary" onClick={() => setEtape(etape - 1)}>Précédent</button> : <Link to="/etudiant" className="btn btn-secondary">Annuler</Link>}
        </div>
        <div className="row">
          <button className="btn btn-secondary" onClick={brouillon} disabled={busy}>Enregistrer le brouillon</button>
          {etape < 2
            ? <button className="btn btn-primary" onClick={suivant}>{etape === 0 ? 'Générer la lettre →' : 'Continuer vers le récapitulatif'}</button>
            : <button className="btn btn-primary" disabled={!certifie || busy} onClick={soumettre}><Icon name="send" size={16} /> Soumettre la demande</button>}
        </div>
      </div>
    </>
  );
}
