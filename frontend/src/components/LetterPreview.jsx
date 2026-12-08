import { fakeHash } from '../utils';
import { textesLettre, dateFr, dateEn } from '../lettre';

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
  const date = demande.signeLe || demande.soumiseLe || new Date().toISOString();
  const tx = textesLettre({ destinataire: demande.destinataire, debut: demande.debut, fin: demande.fin });
  // Nom affiche comme sur le modele : NOM PRENOM(S) en majuscules
  const prenom = e.prenom || '';
  const famille = e.nomFamille || (prenom && e.nom?.startsWith(prenom) ? e.nom.slice(prenom.length).trim() : e.nom || '');
  const nomAffiche = `${famille} ${prenom}`.trim().toUpperCase();
  const refLettre = `${String(demande.id).replace('STG-', '')}/UDo/ENSPD/DSE/SFAIP`;
  const periodeOk = demande.debut && demande.fin;
  return (
    <div className={`letter ${compact ? 'compact' : ''}`}>
      <div className="lh2">
        <img src="/assets/logo-udo.jpg" alt="Université de Douala" />
        <div className="inst">
          <div><b>REPUBLIQUE DU CAMEROUN</b><i>Paix – Travail – Patrie</i><span>-------------</span><b>UNIVERSITE DE DOUALA</b><span>-----------</span><b>ECOLE NATIONALE SUPERIEURE POLYTECHNIQUE DE DOUALA</b><span>-----------</span><b>B.P. 2701 Douala<br />Tél. (237) 697 542 240<br />Site web : www.enspd-udo.cm</b></div>
          <div><b>REPUBLIC OF CAMEROON</b><i>Peace – Work – Fatherland</i><span>-------------</span><b>THE UNIVERSITY OF DOUALA</b><span>-----------</span><b>NATIONAL HIGHER POLYTECHNIC SCHOOL OF DOUALA</b><span>-----------</span><b>P.O.Box:2701 Douala<br />Phone :(237) 697 542 240<br />Email: contact@enspd-udo.cm</b></div>
        </div>
        <img src="/assets/logo-enspd.png" alt="Logo Polytech ENSPD" />
      </div>
      <div className="meta" style={{ marginTop: 10 }}>
        <b>N/Réf.: {refLettre}</b>
        <b>Douala, le {dateFr(date)} / the {dateEn(date)}</b>
      </div>
      <div className="dest">
        <b>Le Directeur / The Director</b>
        <b>À / To</b>
        <b>{tx.destinataireFr}</b>
        <i>{tx.destinataireEn}</i>
        <b>{String(demande.entreprise || '').toUpperCase()}</b>
        {demande.adresse && <span>{demande.adresse}</span>}
      </div>
      <p className="obj2"><b>Objet : Recommandation pour un stage académique</b><br /><i>Subject: Recommendation for an academic internship</i></p>
      <p><b>Nom de l’étudiant(e) / <i>Name of the student</i> : {nomAffiche}</b><br /><b>Niveau / Level : {e.niveau} &nbsp; Filière / Branch : {String(e.filiere || '').toUpperCase()}</b></p>
      {periodeOk ? (
        <div className="cols" style={{ marginTop: 8 }}>
          <div>{tx.fr.map((p, i) => <p key={i}>{p}</p>)}</div>
          <div>{tx.en.map((p, i) => <p key={i}>{p}</p>)}</div>
        </div>
      ) : <p className="muted">Renseignez les dates du stage pour afficher le texte de la lettre.</p>}
      <div className="dirlabel"><b>Le Directeur / The Director</b></div>
      {signee ? (
        <div className="sign">
          <Qr value={demande.id} />
          <div>
            <b>Signature personnelle, cachet et signature électronique (PAdES) apposés par le Directeur</b><br />
            Réf. {demande.id} · Vérification : /verification/{demande.id}
          </div>
        </div>
      ) : (
        <div className="sign pending">Emplacement de la signature et du cachet du Directeur, et de la signature électronique (apposés après approbation)</div>
      )}
    </div>
  );
}
