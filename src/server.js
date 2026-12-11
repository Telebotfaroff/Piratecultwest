'use strict';

require('dotenv').config();

const { readConfig } = require('./config');
const { openDatabase, runMigrations } = require('./db');
const { createApp } = require('./app');

async function main() {
  const config = readConfig();
  const db = openDatabase(config.dbPath);
  runMigrations(db);

  const app = createApp({ config, db });
  const shutdown = async (signal) => {
    app.log.info({ signal }, 'Shutting down');
    try {
      await app.close();
    } finally {
      db.close();
      process.exit(0);
    }
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  console.error('Startup failed:', error.message);
  process.exit(1);
});
