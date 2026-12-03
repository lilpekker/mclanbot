import { db } from '../index.js';

function mapTicketType(row) {
  return {
    guildId: row.guild_id,
    key: row.key,
    label: row.label,
    emoji: row.emoji,
    description: row.description,
    staffRoleId: row.staff_role_id,
    sort: row.sort,
  };
}

function mapTicket(row) {
  return {
    id: row.id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    ownerId: row.owner_id,
    type: row.type,
    subject: row.subject,
    description: row.description,
    status: row.status === 'closed' ? 'closed' : 'open',
    claimedBy: row.claimed_by,
    lastActivityAt: row.last_activity_at,
    inactivityWarnedAt: row.inactivity_warned_at,
    createdAt: row.created_at,
    closedAt: row.closed_at,
    closedBy: row.closed_by,
    closeReason: row.close_reason,
    transcriptPath: row.transcript_path,
  };
}

export function listTicketTypes(guildId) {
  const rows = db
    .prepare('SELECT * FROM ticket_types WHERE guild_id = ? ORDER BY sort ASC, label ASC')
    .all(guildId);
  return rows.map(mapTicketType);
}

export function getTicketType(guildId, key) {
  const row = db.prepare('SELECT * FROM ticket_types WHERE guild_id = ? AND key = ?').get(guildId, key);
  return row ? mapTicketType(row) : null;
}

export function upsertTicketType(type) {
  db.prepare(
    `INSERT INTO ticket_types (guild_id, key, label, emoji, description, staff_role_id, sort)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (guild_id, key) DO UPDATE SET
       label = excluded.label, emoji = excluded.emoji, description = excluded.description,
       staff_role_id = excluded.staff_role_id, sort = excluded.sort`,
  ).run(type.guildId, type.key, type.label, type.emoji, type.description, type.staffRoleId, type.sort);
}

export function clearTicketTypes(guildId) {
  db.prepare('DELETE FROM ticket_types WHERE guild_id = ?').run(guildId);
}

export function createTicket(input) {
  const now = Date.now();
  const result = db
    .prepare(
      `INSERT INTO tickets (guild_id, channel_id, owner_id, type, subject, description, status, last_activity_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
    )
    .run(input.guildId, input.channelId, input.ownerId, input.type, input.subject, input.description, now, now);

  return getTicket(input.guildId, Number(result.lastInsertRowid));
}

export function getTicket(guildId, id) {
  const row = db.prepare('SELECT * FROM tickets WHERE guild_id = ? AND id = ?').get(guildId, id);
  return row ? mapTicket(row) : null;
}

export function getTicketByChannel(channelId) {
  const row = db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId);
  return row ? mapTicket(row) : null;
}

export function listOpenTickets(guildId) {
  const rows = db
    .prepare("SELECT * FROM tickets WHERE guild_id = ? AND status = 'open' ORDER BY created_at ASC")
    .all(guildId);
  return rows.map(mapTicket);
}

export function listTickets(guildId) {
  const rows = db.prepare('SELECT * FROM tickets WHERE guild_id = ? ORDER BY created_at DESC').all(guildId);
  return rows.map(mapTicket);
}

export function countUserOpenTickets(guildId, userId, type) {
  const row = type
    ? db
        .prepare(
          "SELECT COUNT(*) AS count FROM tickets WHERE guild_id = ? AND owner_id = ? AND type = ? AND status = 'open'",
        )
        .get(guildId, userId, type)
    : db
        .prepare("SELECT COUNT(*) AS count FROM tickets WHERE guild_id = ? AND owner_id = ? AND status = 'open'")
        .get(guildId, userId);
  return row.count;
}

export function lastTicketAt(guildId, userId) {
  const row = db
    .prepare('SELECT MAX(created_at) AS last FROM tickets WHERE guild_id = ? AND owner_id = ?')
    .get(guildId, userId);
  return row.last ?? null;
}

export function nextTicketNumber(guildId) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM tickets WHERE guild_id = ?').get(guildId);
  return row.count + 1;
}

const TICKET_COLUMNS = {
  status: 'status',
  claimedBy: 'claimed_by',
  lastActivityAt: 'last_activity_at',
  inactivityWarnedAt: 'inactivity_warned_at',
  closedAt: 'closed_at',
  closedBy: 'closed_by',
  closeReason: 'close_reason',
  transcriptPath: 'transcript_path',
};

export function updateTicket(guildId, id, patch) {
  const sets = [];
  const values = [];
  for (const [key, value] of Object.entries(patch)) {
    const column = TICKET_COLUMNS[key];
    if (!column) continue;
    sets.push(`${column} = ?`);
    values.push(value ?? null);
  }
  if (!sets.length) return;
  values.push(guildId, id);
  db.prepare(`UPDATE tickets SET ${sets.join(', ')} WHERE guild_id = ? AND id = ?`).run(...values);
}

export function touchTicket(channelId, at = Date.now()) {
  db.prepare("UPDATE tickets SET last_activity_at = ?, inactivity_warned_at = NULL WHERE channel_id = ? AND status = 'open'").run(
    at,
    channelId,
  );
}

export function deleteTicket(guildId, id) {
  db.prepare('DELETE FROM tickets WHERE guild_id = ? AND id = ?').run(guildId, id);
}
