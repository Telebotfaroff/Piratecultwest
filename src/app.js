'use strict';

const crypto = require('node:crypto');
const Fastify = require('fastify');

function safeTokenEqual(actual, expected) {
  const a = Buffer.from(String(actual || ''));
  const b = Buffer.from(String(expected || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createApp({ config, db, logger = true }) {
  const app = Fastify({
    logger: logger ? { level: config.logLevel } : false,
    bodyLimit: 1024 * 1024
  });

  app.get('/health', async (_request, reply) => {
    try {
      db.prepare('SELECT 1').get();
      return { ok: true, service: 'piratecultwest-api', database: 'ok' };
    } catch {
      reply.code(503);
      return { ok: false, service: 'piratecultwest-api', database: 'error' };
    }
  });

  app.addHook('preHandler', async (request, reply) => {
    if (!request.url.startsWith('/internal/')) return;
    const header = request.headers.authorization || '';
    const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!safeTokenEqual(supplied, config.internalApiToken)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  app.post('/internal/v1/users', {
    schema: {
      body: {
        type: 'object',
        required: ['telegramUserId'],
        additionalProperties: false,
        properties: {
          telegramUserId: { type: 'string', minLength: 1, maxLength: 32 },
          username: { type: 'string', maxLength: 64 },
          firstName: { type: 'string', maxLength: 128 },
          lastName: { type: 'string', maxLength: 128 }
        }
      }
    }
  }, async (request) => {
    const { telegramUserId, username = null, firstName = null, lastName = null } = request.body;
    db.prepare(`
      INSERT INTO users (telegram_user_id, username, first_name, last_name, last_seen_at)
      VALUES (@telegramUserId, @username, @firstName, @lastName, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(telegram_user_id) DO UPDATE SET
        username = excluded.username,
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    `).run({ telegramUserId, username, firstName, lastName });

    const user = db.prepare(
      'SELECT id, telegram_user_id, username, first_name, last_name, is_blocked FROM users WHERE telegram_user_id = ?'
    ).get(telegramUserId);
    return { user };
  });

  app.post('/internal/v1/videos', {
    schema: {
      body: {
        type: 'object',
        required: ['title', 'archiveChannelId', 'archiveMessageId'],
        additionalProperties: false,
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 1024 },
          source: { type: 'string', maxLength: 128 },
          archiveChannelId: { type: 'string', minLength: 1, maxLength: 64 },
          archiveMessageId: { type: 'string', minLength: 1, maxLength: 64 },
          telegramFileId: { type: 'string', maxLength: 4096 },
          telegramFileUniqueId: { type: 'string', maxLength: 256 },
          fileSize: { type: 'integer', minimum: 0 },
          durationSeconds: { type: 'integer', minimum: 0 },
          width: { type: 'integer', minimum: 0 },
          height: { type: 'integer', minimum: 0 },
          thumbnailKey: { type: 'string', maxLength: 1024 },
          partGroupId: { type: 'string', maxLength: 128 },
          partNumber: { type: 'integer', minimum: 1 },
          partTotal: { type: 'integer', minimum: 1 }
        }
      }
    }
  }, async (request) => {
    const b = request.body;
    const result = db.prepare(`
      INSERT INTO videos (
        title, source, archive_channel_id, archive_message_id,
        telegram_file_id, telegram_file_unique_id, file_size,
        duration_seconds, width, height, thumbnail_key,
        part_group_id, part_number, part_total
      ) VALUES (
        @title, @source, @archiveChannelId, @archiveMessageId,
        @telegramFileId, @telegramFileUniqueId, @fileSize,
        @durationSeconds, @width, @height, @thumbnailKey,
        @partGroupId, @partNumber, @partTotal
      )
      ON CONFLICT(archive_channel_id, archive_message_id) DO UPDATE SET
        title = excluded.title,
        source = excluded.source,
        telegram_file_id = excluded.telegram_file_id,
        telegram_file_unique_id = excluded.telegram_file_unique_id,
        file_size = excluded.file_size,
        duration_seconds = excluded.duration_seconds,
        width = excluded.width,
        height = excluded.height,
        thumbnail_key = excluded.thumbnail_key,
        part_group_id = excluded.part_group_id,
        part_number = excluded.part_number,
        part_total = excluded.part_total,
        status = 'active',
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    `).run({
      title: b.title,
      source: b.source || null,
      archiveChannelId: b.archiveChannelId,
      archiveMessageId: b.archiveMessageId,
      telegramFileId: b.telegramFileId || null,
      telegramFileUniqueId: b.telegramFileUniqueId || null,
      fileSize: b.fileSize ?? null,
      durationSeconds: b.durationSeconds ?? null,
      width: b.width ?? null,
      height: b.height ?? null,
      thumbnailKey: b.thumbnailKey || null,
      partGroupId: b.partGroupId || null,
      partNumber: b.partNumber ?? null,
      partTotal: b.partTotal ?? null
    });

    const video = db.prepare(
      'SELECT id, title, source, archive_channel_id, archive_message_id, status FROM videos WHERE archive_channel_id = ? AND archive_message_id = ?'
    ).get(b.archiveChannelId, b.archiveMessageId);
    return { video, changes: result.changes };
  });

  app.get('/internal/v1/videos', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          q: { type: 'string', maxLength: 200 },
          source: { type: 'string', maxLength: 128 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          offset: { type: 'integer', minimum: 0, maximum: 1000000, default: 0 }
        }
      }
    }
  }, async (request) => {
    const { q = '', source, limit = 20, offset = 0 } = request.query;
    let videos;
    if (q.trim()) {
      const terms = q.trim().split(/\\s+/)
        .map((term) => `"${term.replace(/"/g, '""')}"*`).join(' ');
      videos = db.prepare(`
        SELECT v.id, v.title, v.source, v.archive_channel_id, v.archive_message_id,
               v.file_size, v.duration_seconds, v.width, v.height,
               v.part_group_id, v.part_number, v.part_total, v.indexed_at
        FROM videos_fts f JOIN videos v ON v.id = f.rowid
        WHERE videos_fts MATCH ? AND v.status = 'active'
          AND (? IS NULL OR v.source = ?)
        ORDER BY v.indexed_at DESC LIMIT ? OFFSET ?
      `).all(terms, source || null, source || null, limit, offset);
    } else {
      videos = db.prepare(`
        SELECT id, title, source, archive_channel_id, archive_message_id,
               file_size, duration_seconds, width, height,
               part_group_id, part_number, part_total, indexed_at
        FROM videos
        WHERE status = 'active' AND (? IS NULL OR source = ?)
        ORDER BY indexed_at DESC LIMIT ? OFFSET ?
      `).all(source || null, source || null, limit, offset);
    }
    return { videos, limit, offset };
  });

  app.get('/internal/v1/admin/summary', async () => {
    const users = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const videos = db.prepare("SELECT COUNT(*) AS count FROM videos WHERE status = 'active'").get().count;
    const deliveryBots = db.prepare('SELECT COUNT(*) AS count FROM delivery_bots').get().count;
    return { users, videos, deliveryBots };
  });

  return app;
}

module.exports = { createApp };
