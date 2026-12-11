'use strict';

require('dotenv').config();

const { Bot } = require('grammy');

function parseAdminIds(value) {
  return new Set(
    String(value || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  );
}

function isAdmin(ctx, adminIds) {
  return Boolean(ctx.from && adminIds.has(String(ctx.from.id)));
}

async function main() {
  const token = String(process.env.ADMIN_BOT_TOKEN || '').trim();
  const adminIds = parseAdminIds(process.env.ADMIN_TELEGRAM_IDS);
  const apiToken = String(process.env.INTERNAL_API_TOKEN || '').trim();
  const apiBaseUrl = String(process.env.API_BASE_URL || 'http://127.0.0.1:3000')
    .replace(/\/$/, '');

  if (!token) throw new Error('ADMIN_BOT_TOKEN is required');
  if (adminIds.size === 0) throw new Error('ADMIN_TELEGRAM_IDS must contain at least one Telegram user ID');
  if (apiToken.length < 32) throw new Error('INTERNAL_API_TOKEN must be at least 32 characters');

  const bot = new Bot(token);

  bot.command('start', async (ctx) => {
    if (!isAdmin(ctx, adminIds)) {
      return ctx.reply('This is the platform administration bot.');
    }
    return ctx.reply('Piratecultwest admin bot is online. Use /admin to view commands.');
  });

  bot.command('admin', async (ctx) => {
    if (!isAdmin(ctx, adminIds)) {
      return ctx.reply('You are not authorized to use admin commands.');
    }
    return ctx.reply(
      '🛠 Piratecultwest Admin\n\n' +
      '/status — backend and database summary\n' +
      '/admin — show this command list'
    );
  });

  bot.command('status', async (ctx) => {
    if (!isAdmin(ctx, adminIds)) {
      return ctx.reply('You are not authorized to use admin commands.');
    }

    try {
      const response = await fetch(`${apiBaseUrl}/internal/v1/admin/summary`, {
        headers: { authorization: `Bearer ${apiToken}` },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) {
        return ctx.reply(`Backend returned HTTP ${response.status}.`);
      }
      const data = await response.json();
      return ctx.reply(
        '📊 Platform status\n\n' +
        `Users: ${data.users}\n` +
        `Indexed videos: ${data.videos}\n` +
        `Registered delivery bots: ${data.deliveryBots}`
      );
    } catch {
      return ctx.reply('Backend is unreachable. Check the API process and API_BASE_URL.');
    }
  });

  bot.catch((error) => {
    console.error('Admin bot update failed:', error.error?.message || 'unknown error');
  });

  await bot.start({
    onStart: (info) => console.log(`Admin bot started as @${info.username}`)
  });
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Admin bot startup failed:', error.message);
    process.exit(1);
  });
}

module.exports = { parseAdminIds, isAdmin };
