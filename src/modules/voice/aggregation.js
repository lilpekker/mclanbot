import { getTotals, getUserChannelTotals, getUserTotal } from '../../db/repos/voice.js';

export function liveSeconds(client, guildId) {
  const now = Date.now();
  const totals = new Map();

  for (const session of client.voiceSessions.values()) {
    if (session.guildId !== guildId) continue;
    const seconds = Math.max(0, Math.round((now - session.joinedAt) / 1000));
    totals.set(session.userId, (totals.get(session.userId) ?? 0) + seconds);
  }

  return totals;
}

export function leaderboard(client, guildId, since) {
  const totals = new Map();

  for (const row of getTotals(guildId, since, 1000)) {
    totals.set(row.userId, row.seconds);
  }

  for (const [userId, seconds] of liveSeconds(client, guildId)) {
    totals.set(userId, (totals.get(userId) ?? 0) + seconds);
  }

  return [...totals.entries()]
    .map(([userId, seconds]) => ({ userId, seconds }))
    .sort((a, b) => b.seconds - a.seconds);
}

export function userSeconds(client, guildId, userId, since) {
  return getUserTotal(guildId, userId, since) + (liveSeconds(client, guildId).get(userId) ?? 0);
}

export { getUserChannelTotals };
