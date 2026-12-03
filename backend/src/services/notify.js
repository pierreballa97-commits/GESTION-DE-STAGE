const { db } = require('../db');
const { nowIso } = require('../utils/dates');

const ins = db.prepare(`INSERT INTO notification (role, destinataire_id, type, titre, message, date_envoi, id_demande)
                        VALUES (?,?,?,?,?,?,?)`);
/** Notifie un role entier (direction/directeur) ou un etudiant precis (matricule). */
function notify({ role, destinataireId = null, type, titre, message, idDemande = null }) {
  ins.run(role, destinataireId, type, titre, message, nowIso(), idDemande);
}
module.exports = { notify };
