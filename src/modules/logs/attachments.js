import fs from 'node:fs';
import path from 'node:path';
import { ATTACHMENTS_DIR } from '../../db/index.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('attachments');

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function sanitize(name) {
  const cleaned = name.replace(/[^\w.\-]+/g, '_');
  return cleaned.length > 0 ? cleaned.slice(-100) : 'dosya';
}

export async function archiveAttachments(messageId, attachments) {
  const stored = [];
  const skipped = [];

  if (attachments.size === 0) return { stored, skipped };

  const day = new Date().toISOString().slice(0, 10);
  const directory = path.join(ATTACHMENTS_DIR, day, messageId);

  let index = 0;
  for (const attachment of attachments.values()) {
    index += 1;
    if (attachment.size > MAX_FILE_BYTES) {
      skipped.push(`${attachment.name} (25MB uzeri)`);
      continue;
    }

    try {
      const response = await fetch(attachment.url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) {
        skipped.push(`${attachment.name} (HTTP ${response.status})`);
        continue;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      fs.mkdirSync(directory, { recursive: true });
      const filename = `${index}-${sanitize(attachment.name)}`;
      const target = path.join(directory, filename);
      fs.writeFileSync(target, buffer);
      stored.push({
        name: attachment.name,
        relativePath: path.relative(ATTACHMENTS_DIR, target).split(path.sep).join('/'),
        size: attachment.size,
      });
    } catch (error) {
      log.warn({ err: error, url: attachment.url }, 'ek indirilemedi');
      skipped.push(`${attachment.name} (indirilemedi)`);
    }
  }

  return { stored, skipped };
}
