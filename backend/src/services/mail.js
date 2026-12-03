const nodemailer = require('nodemailer');
const config = require('../config');

const transport = config.smtpUrl
  ? nodemailer.createTransport(config.smtpUrl)
  : nodemailer.createTransport({ jsonTransport: true });

const outbox = []; // utile en dev/test : derniers e-mails "envoyes"

async function sendMail({ to, subject, text }) {
  outbox.push({ to, subject, text, at: new Date().toISOString() });
  if (outbox.length > 50) outbox.shift();
  try {
    await transport.sendMail({ from: config.mailFrom, to, subject, text });
  } catch (e) {
    console.error('[mail] échec d\'envoi à', to, e.message); // l'échec d'e-mail ne bloque jamais le métier
  }
  if (!config.smtpUrl && !config.isProd && config.env !== 'test') {
    console.log(`[mail:simule] -> ${to} | ${subject}\n${text}\n`);
  }
}
module.exports = { sendMail, outbox };
