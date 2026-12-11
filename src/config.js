'use strict';

function readConfig(env = process.env) {
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const token = String(env.INTERNAL_API_TOKEN || '').trim();
  if (token.length < 32) {
    throw new Error('INTERNAL_API_TOKEN is required and must be at least 32 characters');
  }

  return Object.freeze({
    host: env.HOST || '0.0.0.0',
    port,
    logLevel: env.LOG_LEVEL || 'info',
    dbPath: env.DB_PATH || './data/piratecultwest.sqlite',
    internalApiToken: token
  });
}

module.exports = { readConfig };
