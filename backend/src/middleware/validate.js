const { z } = require('zod');
const { bad } = require('../utils/errors');

z.config(z.locales.fr()); // messages de validation en français
const validate = (schema, where = 'body') => (req, _res, next) => {
  const r = schema.safeParse(req[where]);
  if (!r.success) {
    return next(bad('Données invalides.', r.error.issues.map((i) => ({ champ: i.path.join('.'), message: i.message }))));
  }
  req[where] = r.data;
  next();
};
module.exports = { validate };
