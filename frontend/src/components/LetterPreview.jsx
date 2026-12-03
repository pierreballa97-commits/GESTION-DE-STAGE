import { fakeHash, fmtDateLong, duree } from '../utils';

// Pseudo QR décoratif de l'aperçu HTML. Le PDF final contient un vrai QR code généré par le serveur.
function Qr({ value }) {
  const n = 21; const h = fakeHash(value);
  const cells = [];
  const finder = (x, y) => (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let on;
    if (finder(x, y)) {
      const fx = x % 14, fy = y % 14;
      on = fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
    } else on = parseInt(h[(x * 7 + y * 13) % 64], 16) % 2 === 0;
    if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  }
  return <svg className="qr" viewBox={`0 0 ${n} ${n}`} fill="#18334b" shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" />{cells}</svg>;
}

export default function LetterPreview({ demande, signee = false, compact = false }) {
  const e = demande.etu;
  const dur = duree(demande.debut, demande.fin);
  const semaines = dur ? dur.semaines : demande.duree;
  const date = demande.signeLe || demande.soumiseLe || new Date().toISOString();
  return (
    <div className={`letter ${compact ? 'compact' : ''}`}>
      <div className="lh">
        <div><b>Université de Douala</b>École Nationale Supérieure Polytechnique de Douala</div>
        <img src="/assets/logo.png" alt="Logo Polytech ENSPD" />
        <div><b>The University of Douala</b>National Advanced School of Engineering of Douala</div>
      </div>
      <hr />
      <div className="meta">
        <span>N° {demande.id.replace('STG-', '')}/UDo/ENSPD/DSE/SFAIP</span>
        <span>Douala, le {fmtDateLong(date)}</span>
      </div>
      <p style={{ marginTop: 8 }}><b>À {demande.destinataire}</b><br />{demande.entreprise}<br />{demande.adresse}</p>
      <div className="obj">Objet : lettre de recommandation de stage</div>
      <p><b>Nom : </b>{e.nom} · <b>Niveau : </b>{e.niveau} · <b>Filière : </b>{e.filiere}</p>
      <div className="cols" style={{ marginTop: 8 }}>
        <div>
          <h5>Français</h5>
          <p>Monsieur, j’ai l’honneur de recommander à votre bienveillante attention l’étudiant(e) {e.nom}, inscrit(e) en niveau {e.niveau}, filière {e.filiere}, matricule {e.matricule}.</p>
          <p>Il/elle sollicite un stage au sein de {demande.entreprise} du {fmtDateLong(demande.debut)} au {fmtDateLong(demande.fin)}, soit {semaines} semaines. Nous vous remercions de l’accueil que vous voudrez bien lui réserver.</p>
        </div>
        <div>
          <h5>English</h5>
          <p>Dear Sir, I have the honour to recommend to your kind attention the student {e.nom}, enrolled in level {e.niveau}, {e.filiere}, registration number {e.matricule}.</p>
          <p>He/she is applying for an internship at {demande.entreprise} from {fmtDateLong(demande.debut)} to {fmtDateLong(demande.fin)}, i.e. {semaines} weeks. We thank you in advance for your kind reception.</p>
        </div>
      </div>
      {signee ? (
        <div className="sign">
          <Qr value={demande.id} />
          <div>
            <b>Signé électroniquement (PAdES) · Directeur de l’ENSPD</b><br />
            Réf. {demande.id} · Vérification : /verification/{demande.id}
          </div>
        </div>
      ) : (
        <div className="sign pending">Zone de signature électronique PAdES (apposée par le Directeur après approbation)</div>
      )}
    </div>
  );
}
