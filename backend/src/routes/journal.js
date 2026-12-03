const express = require('express');
const { db } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { wrap } = require('../utils/errors');

const router = express.Router();
router.use(authenticate, requireRole('direction', 'directeur'));

router.get('/', wrap((req, res) => {
  const limite = Math.min(Math.max(parseInt(req.query.limite, 10) || 100, 1), 500);
  const q = req.query.q ? `%${req.query.q}%` : null;
  const rows = db.prepare(`SELECT id, date, utilisateur, role, action, reference, detail FROM journal_audit
    WHERE (? IS NULL OR utilisateur LIKE ? OR action LIKE ? OR reference LIKE ? OR detail LIKE ?)
    ORDER BY id DESC LIMIT ?`).all(q, q, q, q, q, limite);
  const ROLE = { etudiant: 'Étudiant', direction: 'Direction', directeur: 'Directeur' };
  res.json(rows.map((r) => ({ ...r, role: ROLE[r.role] || r.role })));
}));
module.exports = router;
