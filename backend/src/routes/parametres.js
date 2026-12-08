const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { wrap } = require('../utils/errors');
const { audit } = require('../services/audit');
const calendrier = require('../services/calendrier');

const router = express.Router();
router.use(authenticate);

const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date AAAA-MM-JJ').refine((s) => !Number.isNaN(Date.parse(s)), 'date invalide');
const periode = z.object({
  debut: jour, fin: jour,
  mois: z.coerce.number().int().min(1, '1 mois minimum').max(12, '12 mois maximum').optional(),
}).refine((p) => p.fin > p.debut, { path: ['fin'], message: 'la fin doit suivre le début' }).nullable();

// Calendrier academique des stages : lisible par tous les comptes connectes
router.get('/calendrier', wrap((_req, res) => res.json(calendrier.lire())));

// Modification : Direction et Directeur
router.put('/calendrier', requireRole('direction', 'directeur'), validate(z.object({
  annee: z.string().trim().regex(/^\d{4}-\d{4}$/, 'année académique AAAA-AAAA').optional(),
  periodes: z.object(Object.fromEntries(config.niveaux.map((n) => [n, periode.optional()]))),
})), wrap((req, res) => {
  const avant = calendrier.lire();
  const out = calendrier.enregistrer(req.body, req.user.nom);
  const resume = config.niveaux.map((n) => `${n}: ${out.periodes[n] ? `${out.periodes[n].debut} → ${out.periodes[n].fin} (${out.periodes[n].mois} mois)` : '—'}`).join(' ; ');
  audit(req.user, 'Calendrier des stages modifié', null, resume);
  res.json({ ...out, avant: avant.periodes });
}));

module.exports = router;
