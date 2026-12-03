import { db } from '../index.js';

export function startSession(guildId, userId, channelId, joinedAt = Date.now()) {
  const result = db
    .prepare(
      'INSERT INTO voice_sessions (guild_id, user_id, channel_id, joined_at, left_at, seconds, stale) VALUES (?, ?, ?, ?, NULL, NULL, 0)',
    )
    .run(guildId, userId, channelId, joinedAt);
  return Number(result.lastInsertRowid);
}

export function closeSession(sessionId, leftAt = Date.now(), stale = false) {
  const row = db.prepare('SELECT joined_at FROM voice_sessions WHERE id = ? AND left_at IS NULL').get(sessionId);
  if (!row) return;
  const seconds = Math.max(0, Math.round((leftAt - row.joined_at) / 1000));
  db.prepare('UPDATE voice_sessions SET left_at = ?, seconds = ?, stale = ? WHERE id = ?').run(
    leftAt,
    seconds,
    stale ? 1 : 0,
    sessionId,
  );
}

export function discardSession(sessionId) {
  db.prepare('DELETE FROM voice_sessions WHERE id = ?').run(sessionId);
}

export function discardAllOpenSessions() {
  const result = db.prepare('DELETE FROM voice_sessions WHERE left_at IS NULL').run();
  return result.changes;
}

export function closeAllOpenSessions(leftAt = Date.now(), stale = true) {
  const rows = db.prepare('SELECT id FROM voice_sessions WHERE left_at IS NULL').all();
  const transaction = db.transaction(() => {
    for (const row of rows) closeSession(row.id, leftAt, stale);
  });
  transaction();
  return rows.length;
}

function sinceClause(since) {
  return since ? { clause: 'AND joined_at >= ?', params: [since] } : { clause: '', params: [] };
}

export function getTotals(guildId, since, limit = 100) {
  const { clause, params } = sinceClause(since);
  const rows = db
    .prepare(
      `SELECT user_id, SUM(seconds) AS seconds FROM voice_sessions
       WHERE guild_id = ? AND seconds IS NOT NULL ${clause}
       GROUP BY user_id ORDER BY seconds DESC LIMIT ?`,
    )
    .all(guildId, ...params, limit);
  return rows.map((row) => ({ userId: row.user_id, seconds: row.seconds }));
}

export function getUserTotal(guildId, userId, since) {
  const { clause, params } = sinceClause(since);
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(seconds), 0) AS seconds FROM voice_sessions
       WHERE guild_id = ? AND user_id = ? AND seconds IS NOT NULL ${clause}`,
    )
    .get(guildId, userId, ...params);
  return row.seconds;
}

export function getUserChannelTotals(guildId, userId, since) {
  const { clause, params } = sinceClause(since);
  const rows = db
    .prepare(
      `SELECT channel_id, SUM(seconds) AS seconds FROM voice_sessions
       WHERE guild_id = ? AND user_id = ? AND seconds IS NOT NULL ${clause}
       GROUP BY channel_id ORDER BY seconds DESC LIMIT 5`,
    )
    .all(guildId, userId, ...params);
  return rows.map((row) => ({ channelId: row.channel_id, seconds: row.seconds }));
}

export function pruneSessions(beforeTs) {
  const result = db.prepare('DELETE FROM voice_sessions WHERE left_at IS NOT NULL AND left_at < ?').run(beforeTs);
  return result.changes;
}
