'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAdminIds, isAdmin } = require('../src/bots/admin');

test('parses and normalizes configured admin Telegram IDs', () => {
  const ids = parseAdminIds('12345, 67890,,12345 ');
  assert.equal(ids.size, 2);
  assert.ok(ids.has('12345'));
  assert.ok(ids.has('67890'));
});

test('admin check compares Telegram IDs as strings', () => {
  const ids = new Set(['12345']);
  assert.equal(isAdmin({ from: { id: 12345 } }, ids), true);
  assert.equal(isAdmin({ from: { id: 99999 } }, ids), false);
  assert.equal(isAdmin({}, ids), false);
});
