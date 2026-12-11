'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readConfig } = require('../src/config');

test('requires a sufficiently long internal API token', () => {
  assert.throws(
    () => readConfig({ INTERNAL_API_TOKEN: 'short' }),
    /at least 32 characters/
  );
});

test('reads valid configuration and applies defaults', () => {
  const config = readConfig({ INTERNAL_API_TOKEN: 'x'.repeat(40) });
  assert.equal(config.port, 3000);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.dbPath, './data/piratecultwest.sqlite');
});
