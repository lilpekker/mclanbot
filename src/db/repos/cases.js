import { db } from '../index.js';

function mapCase(row) {
  return {
    id: row.id,
    guildId: row.guild_id,
    type: row.type,
    targetId: row.target_id,
    actorId: row.actor_id,
    reason: row.reason,
    durationMs: row.duration_ms,
    expiresAt: row.expires_at,
    active: row.active === 1,
    note: row.note,
    channelId: row.channel_id,
    messageId: row.message_id,
    createdAt: row.created_at,
  };
}

export function createCase(input) {
  const result = db
    .prepare(
      `INSERT INTO cases (guild_id, type, target_id, actor_id, reason, duration_ms, expires_at, active, channel_id, message_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      input.type,
      input.targetId ?? null,
      input.actorId,
      input.reason ?? null,
      input.durationMs ?? null,
      input.expiresAt ?? null,
      input.channelId ?? null,
      input.messageId ?? null,
      Date.now(),
    );

  return getCase(input.guildId, Number(result.lastInsertRowid));
}

export function getCase(guildId, caseId) {
  const row = db.prepare('SELECT * FROM cases WHERE guild_id = ? AND id = ?').get(guildId, caseId);
  return row ? mapCase(row) : null;
}

export function listCases(guildId, targetId, limit = 10, offset = 0) {
  const rows = db
    .prepare(
      `SELECT * FROM cases WHERE guild_id = ? AND target_id = ?
       ORDER BY id DESC LIMIT ? OFFSET ?`,
    )
    .all(guildId, targetId, limit, offset);
  return rows.map(mapCase);
}

export function countCases(guildId, targetId) {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM cases WHERE guild_id = ? AND target_id = ?')
    .get(guildId, targetId);
  return row.count;
}

export function getActiveTimeout(guildId, targetId) {
  const row = db
    .prepare(
      "SELECT * FROM cases WHERE guild_id = ? AND target_id = ? AND type = 'TIMEOUT' AND active = 1 ORDER BY id DESC LIMIT 1",
    )
    .get(guildId, targetId);
  return row ? mapCase(row) : null;
}

export function countAllCases(guildId) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM cases WHERE guild_id = ?').get(guildId);
  return row.count;
}

export function setCaseActive(guildId, caseId, active) {
  db.prepare('UPDATE cases SET active = ? WHERE guild_id = ? AND id = ?').run(active ? 1 : 0, guildId, caseId);
}

export function setCaseNote(guildId, caseId, note) {
  db.prepare('UPDATE cases SET note = ? WHERE guild_id = ? AND id = ?').run(note, guildId, caseId);
}

export function deactivateExpiredTimeouts(guildId) {
  const result = db
    .prepare(
      `UPDATE cases SET active = 0
       WHERE guild_id = ? AND type = 'TIMEOUT' AND active = 1 AND expires_at IS NOT NULL AND expires_at <= ?`,
    )
    .run(guildId, Date.now());
  return result.changes;
}
