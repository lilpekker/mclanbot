import { db } from '../index.js';

function mapLock(row) {
  return {
    channelId: row.channel_id,
    guildId: row.guild_id,
    prevOverwrites: row.prev_overwrites,
    lockedBy: row.locked_by,
    lockedAt: row.locked_at,
  };
}

export function saveLock(channelId, guildId, prevOverwrites, lockedBy) {
  db.prepare(
    `INSERT INTO channel_locks (channel_id, guild_id, prev_overwrites, locked_by, locked_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (channel_id) DO UPDATE SET
       prev_overwrites = excluded.prev_overwrites,
       locked_by = excluded.locked_by,
       locked_at = excluded.locked_at`,
  ).run(channelId, guildId, prevOverwrites, lockedBy, Date.now());
}

export function getLock(channelId) {
  const row = db.prepare('SELECT * FROM channel_locks WHERE channel_id = ?').get(channelId);
  return row ? mapLock(row) : null;
}

export function deleteLock(channelId) {
  db.prepare('DELETE FROM channel_locks WHERE channel_id = ?').run(channelId);
}

export function listLocks(guildId) {
  const rows = db.prepare('SELECT * FROM channel_locks WHERE guild_id = ?').all(guildId);
  return rows.map(mapLock);
}
