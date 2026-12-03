const config = require('./config');
const { createApp } = require('./app');
require('./db');

const app = createApp();
app.listen(config.port, () => {
  console.log(`ENSPD Gestion de stage - API sur http://localhost:${config.port}  (env: ${config.env})`);
  if (config.demoServerSigning) console.warn('/!\\ DEMO_SERVER_SIGNING actif : signature par clé de demonstration (jamais en production).');
});
