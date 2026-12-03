import { db } from '../index.js';

function mapWarning(row) {
  return {
    id: row.id,
    caseId: row.case_id,
    guildId: row.guild_id,
    userId: row.user_id,
    actorId: row.actor_id,
    reason: row.reason,
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

export function addWarning(input) {
  const result = db
    .prepare(
      `INSERT INTO warnings (case_id, guild_id, user_id, actor_id, reason, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
    )
    .run(input.caseId, input.guildId, input.userId, input.actorId, input.reason ?? null, Date.now());

  return listWarnings(input.guildId, input.userId).find((warning) => warning.id === Number(result.lastInsertRowid));
}

export function listWarnings(guildId, userId, onlyActive = false) {
  const rows = db
    .prepare(
      `SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ${onlyActive ? 'AND active = 1' : ''}
       ORDER BY id DESC`,
    )
    .all(guildId, userId);
  return rows.map(mapWarning);
}

export function countActiveWarnings(guildId, userId) {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM warnings WHERE guild_id = ? AND user_id = ? AND active = 1')
    .get(guildId, userId);
  return row.count;
}

export function deactivateWarningByCase(guildId, caseId) {
  const result = db
    .prepare('UPDATE warnings SET active = 0 WHERE guild_id = ? AND case_id = ?')
    .run(guildId, caseId);
  return result.changes > 0;
}

export function deactivateWarning(guildId, warningId) {
  const result = db
    .prepare('UPDATE warnings SET active = 0 WHERE guild_id = ? AND id = ?')
    .run(guildId, warningId);
  return result.changes > 0;
}
