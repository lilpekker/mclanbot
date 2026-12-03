import { db } from '../index.js';

export const LOG_KINDS = ['MOD', 'MEMBER', 'MESSAGE', 'VOICE', 'SERVER', 'TICKET'];

export const LOG_CHANNEL_NAMES = {
  MOD: 'mod-log',
  MEMBER: 'uye-log',
  MESSAGE: 'mesaj-log',
  VOICE: 'ses-log',
  SERVER: 'sunucu-log',
  TICKET: 'ticket-log',
};

export const LOG_KIND_LABELS = {
  MOD: 'Moderasyon',
  MEMBER: 'Uye',
  MESSAGE: 'Mesaj',
  VOICE: 'Ses',
  SERVER: 'Sunucu',
  TICKET: 'Ticket',
};

export function getLogChannels(guildId) {
  const rows = db.prepare('SELECT * FROM log_channels WHERE guild_id = ?').all(guildId);
  const result = {};
  for (const row of rows) {
    result[row.kind] = row.channel_id;
  }
  return result;
}

export function setLogChannel(guildId, kind, channelId) {
  db.prepare(
    `INSERT INTO log_channels (guild_id, kind, channel_id, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (guild_id, kind) DO UPDATE SET channel_id = excluded.channel_id, created_at = excluded.created_at`,
  ).run(guildId, kind, channelId, Date.now());
}

export function removeLogChannel(guildId, kind) {
  db.prepare('DELETE FROM log_channels WHERE guild_id = ? AND kind = ?').run(guildId, kind);
}

export function clearLogChannels(guildId) {
  db.prepare('DELETE FROM log_channels WHERE guild_id = ?').run(guildId);
}

export function markAuditMarker(marker, ttlMs = 15_000) {
  db.prepare(
    `INSERT INTO audit_markers (marker, expires_at) VALUES (?, ?)
     ON CONFLICT (marker) DO UPDATE SET expires_at = excluded.expires_at`,
  ).run(marker, Date.now() + ttlMs);
  db.prepare('DELETE FROM audit_markers WHERE expires_at < ?').run(Date.now());
}

export function hasAuditMarker(marker) {
  const row = db.prepare('SELECT expires_at FROM audit_markers WHERE marker = ?').get(marker);
  return !!row && row.expires_at > Date.now();
}
