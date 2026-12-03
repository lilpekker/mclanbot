import { AuditLogEvent } from 'discord.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('audit');

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), ms);
      timer.unref?.();
    }),
  ]);
}

export async function findExecutor(guild, type, targetId, withinMs = 6000) {
  const auditLogs = await withTimeout(guild.fetchAuditLogs({ type, limit: 6 }), 3000);
  if (!auditLogs) return null;

  const now = Date.now();
  for (const entry of auditLogs.entries.values()) {
    if (entry.targetId !== targetId) continue;
    if (now - entry.createdTimestamp > withinMs) continue;
    const executor = entry.executorId
      ? await guild.members.fetch(entry.executorId).catch(() => null)
      : null;
    return { executorId: entry.executorId ?? null, executor };
  }

  log.debug({ type, targetId }, 'audit kaydi bulunamadi');
  return null;
}

export function executorLabel(info) {
  if (!info?.executorId) return 'Bilinmiyor';
  if (info.executor) return `${info.executor.user.tag} (\`${info.executor.id}\`)`;
  return `\`${info.executorId}\``;
}

/** Ses kanalinda sunucu susturma / sagirlik degisikligini kimin yaptigini bulur. */
export async function findMemberUpdateExecutor(guild, targetId, changeKey, expectedNew, withinMs = 6000) {
  const auditLogs = await withTimeout(guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 8 }), 3000);
  if (!auditLogs) return null;

  const now = Date.now();
  for (const entry of auditLogs.entries.values()) {
    if (entry.targetId !== targetId) continue;
    if (now - entry.createdTimestamp > withinMs) continue;

    const matched = entry.changes.some((change) => change.key === changeKey && change.new === expectedNew);
    if (!matched) continue;

    const executor = entry.executorId
      ? await guild.members.fetch(entry.executorId).catch(() => null)
      : null;
    return { executorId: entry.executorId ?? null, executor };
  }

  return null;
}
