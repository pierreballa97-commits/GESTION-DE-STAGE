const express = require('express');
const { db } = require('../db');
const { authenticate } = require('../middleware/auth');
const { wrap, notFound } = require('../utils/errors');

const router = express.Router();
router.use(authenticate);

// Etudiant : notifications nommees (matricule). Direction/Directeur : notifications du role, lecture individuelle.
const isStudent = (u) => u.role === 'etudiant';
const TON = { approuvee: 'ok', publiee: 'ok', a_publier: 'ok', a_corriger: 'warn', refusee: 'warn' };
const out = (n) => ({ id: n.id_notification, type: n.type, ton: TON[n.type] || 'info', titre: n.titre, texte: n.message, date: n.date_envoi, lu: !!n.lu, demande: n.reference || null });

function listFor(u) {
  return isStudent(u)
    ? db.prepare(`SELECT n.*, d.reference, n.lue AS lu FROM notification n LEFT JOIN demande d USING(id_demande)
                  WHERE n.role='etudiant' AND n.destinataire_id=? ORDER BY n.id_notification DESC LIMIT 100`).all(u.id)
    : db.prepare(`SELECT n.*, d.reference, (nl.id_personnel IS NOT NULL) AS lu FROM notification n LEFT JOIN demande d USING(id_demande)
                  LEFT JOIN notification_lue nl ON nl.id_notification=n.id_notification AND nl.id_personnel=?
                  WHERE n.role=? ORDER BY n.id_notification DESC LIMIT 100`).all(u.id, u.role);
}
function markRead(u, id) {
  if (isStudent(u)) return db.prepare(`UPDATE notification SET lue=1 WHERE role='etudiant' AND destinataire_id=? AND (? IS NULL OR id_notification=?)`).run(u.id, id, id).changes;
  return db.prepare(`INSERT OR IGNORE INTO notification_lue (id_notification, id_personnel)
    SELECT id_notification, ? FROM notification WHERE role=? AND (? IS NULL OR id_notification=?)`).run(u.id, u.role, id, id).changes;
}

router.get('/', wrap((req, res) => {
  const items = listFor(req.user).map(out);
  res.json({ nonLues: items.filter((n) => !n.lu).length, notifications: items });
}));
router.post('/lues', wrap((req, res) => { markRead(req.user, null); res.json({ nonLues: 0 }); }));
router.post('/:id/lue', wrap((req, res) => {
  const id = Number(req.params.id);
  if (!listFor(req.user).some((n) => n.id_notification === id)) throw notFound('Notification introuvable.');
  markRead(req.user, id);
  res.json({ ok: true });
}));
module.exports = router;
