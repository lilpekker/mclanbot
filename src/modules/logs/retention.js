import fs from 'node:fs';
import path from 'node:path';
import { ATTACHMENTS_DIR } from '../../db/index.js';
import { pruneSessions } from '../../db/repos/voice.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('retention');

const DAY_MS = 86_400_000;

export function pruneAttachments(retentionDays) {
  if (retentionDays <= 0) return 0;
  if (!fs.existsSync(ATTACHMENTS_DIR)) return 0;

  const cutoff = Date.now() - retentionDays * DAY_MS;
  let removed = 0;

  for (const entry of fs.readdirSync(ATTACHMENTS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dayMs = Date.parse(`${entry.name}T00:00:00Z`);
    if (Number.isNaN(dayMs) || dayMs >= cutoff) continue;

    try {
      fs.rmSync(path.join(ATTACHMENTS_DIR, entry.name), { recursive: true, force: true });
      removed += 1;
    } catch (error) {
      log.warn({ err: error, directory: entry.name }, 'ek dizini silinemedi');
    }
  }

  return removed;
}

export function runRetention(retentionDays) {
  const removed = pruneAttachments(retentionDays);
  const oldSessions = pruneSessions(Date.now() - 365 * DAY_MS);
  log.info({ removed, oldSessions }, 'temizlik tamamlandi');
}
