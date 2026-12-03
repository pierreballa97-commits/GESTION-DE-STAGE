const { db } = require('../db');
const { nowIso } = require('../utils/dates');

const ins = db.prepare('INSERT INTO journal_audit (date, utilisateur, role, action, reference, detail) VALUES (?,?,?,?,?,?)');
function audit(user, action, reference = null, detail = null) {
  ins.run(nowIso(), user?.nom || user?.email || 'Systeme', user?.role || 'systeme', action, reference, detail);
}
module.exports = { audit };
