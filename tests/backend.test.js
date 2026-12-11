'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase, runMigrations } = require('../src/db');
const { createApp } = require('../src/app');

function setup() {
  const db = openDatabase(':memory:');
  runMigrations(db);
  const config = {
    logLevel: 'silent',
    internalApiToken: 'test-token-that-is-long-enough-123456789'
  };
  const app = createApp({ config, db, logger: false });
  return { app, db, config };
}

test('migrations create core tables and can be applied repeatedly', () => {
  const db = openDatabase(':memory:');
  try {
    runMigrations(db);
    runMigrations(db);
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'"
    ).all().map((row) => row.name);
    assert.ok(tables.includes('users'));
    assert.ok(tables.includes('videos'));
    assert.ok(tables.includes('delivery_bots'));
    assert.ok(tables.includes('schema_migrations'));
    assert.ok(tables.includes('telegram_updates'));
    assert.ok(tables.includes('delivery_jobs'));
    assert.ok(tables.includes('premium_requests'));
    assert.ok(tables.includes('reward_ledger'));
    assert.ok(tables.includes('backup_history'));
  } finally {
    db.close();
  }
});

test('internal API rejects missing credentials', async () => {
  const { app, db } = setup();
  try {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/v1/admin/summary'
    });
    assert.equal(response.statusCode, 401);
  } finally {
    await app.close();
    db.close();
  }
});

test('internal API upserts users and videos and supports title search', async () => {
  const { app, db, config } = setup();
  const headers = { authorization: `Bearer ${config.internalApiToken}` };
  try {
    const userResponse = await app.inject({
      method: 'POST',
      url: '/internal/v1/users',
      headers,
      payload: { telegramUserId: '9000000000001', username: 'catalog_user' }
    });
    assert.equal(userResponse.statusCode, 200);
    assert.equal(userResponse.json().user.telegram_user_id, '9000000000001');

    const videoResponse = await app.inject({
      method: 'POST',
      url: '/internal/v1/videos',
      headers,
      payload: {
        title: 'Sample Archive Video',
        source: 'ARCHIVE_A',
        archiveChannelId: '-1001234567890',
        archiveMessageId: '55',
        fileSize: 1024,
        durationSeconds: 90
      }
    });
    assert.equal(videoResponse.statusCode, 200);

    const searchResponse = await app.inject({
      method: 'GET',
      url: '/internal/v1/videos?q=Sample%20Archive',
      headers
    });
    assert.equal(searchResponse.statusCode, 200);
    assert.equal(searchResponse.json().videos.length, 1);
    assert.equal(searchResponse.json().videos[0].title, 'Sample Archive Video');

    const duplicateUpdate = await app.inject({
      method: 'POST',
      url: '/internal/v1/videos',
      headers,
      payload: {
        title: 'Updated Archive Video',
        source: 'ARCHIVE_A',
        archiveChannelId: '-1001234567890',
        archiveMessageId: '55'
      }
    });
    assert.equal(duplicateUpdate.statusCode, 200);
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM videos').get().count,
      1
    );
  } finally {
    await app.close();
    db.close();
  }
});
