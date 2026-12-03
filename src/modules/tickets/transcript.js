import fs from 'node:fs';
import path from 'node:path';
import { TRANSCRIPTS_DIR } from '../../db/index.js';

function escapeHtml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(value) {
  return new Date(value).toLocaleString('tr-TR');
}

function renderMessage(message) {
  const author = message.author;
  const avatar = author.displayAvatarURL ? author.displayAvatarURL({ size: 64, extension: 'png' }) : '';
  const attachments = [...(message.attachments?.values() ?? [])]
    .map(
      (attachment) =>
        `<div class="attachment"><a href="${escapeHtml(attachment.url)}" target="_blank" rel="noreferrer">${escapeHtml(attachment.name)}</a> <span>${formatBytes(attachment.size)}</span></div>`,
    )
    .join('');

  const content = message.content
    ? message.content
        .split('\n')
        .map((line) => `<div class="line">${escapeHtml(line) || '&nbsp;'}</div>`)
        .join('')
    : '';

  return `
  <article class="message">
    <header>
      <img src="${escapeHtml(avatar)}" alt="" />
      <div>
        <strong>${escapeHtml(author.tag ?? author.username)}</strong>
        <time>${formatDate(message.createdTimestamp)}</time>
      </div>
    </header>
    <div class="content">${content}${attachments}</div>
  </article>`;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildTranscriptHtml(messages, ticket, typeLabel) {
  const rows = messages.map((message) => renderMessage(message)).join('\n');

  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Bilet #${ticket.id} • ${escapeHtml(typeLabel)}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #1a1d21; color: #dbdee1; font-family: "Segoe UI", system-ui, sans-serif; }
  .wrap { max-width: 900px; margin: 0 auto; padding: 24px 16px 64px; }
  .head { background: #23272f; border-left: 4px solid #1f6f43; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px; }
  .head h1 { margin: 0 0 8px; font-size: 20px; }
  .head dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; font-size: 14px; }
  .head dt { color: #949ba4; }
  .head dd { margin: 0; }
  .message { display: flex; gap: 14px; padding: 10px 0; border-bottom: 1px solid #262b31; }
  .message header { display: flex; gap: 10px; align-items: flex-start; min-width: 200px; max-width: 200px; }
  .message header img { width: 40px; height: 40px; border-radius: 50%; }
  .message header strong { display: block; font-size: 14px; color: #f2f3f5; }
  .message header time { font-size: 11px; color: #949ba4; }
  .content { flex: 1; font-size: 14px; line-height: 1.5; word-break: break-word; }
  .line { min-height: 0.6em; }
  .attachment { margin-top: 6px; }
  .attachment span { color: #949ba4; font-size: 12px; }
  .empty { color: #949ba4; text-align: center; padding: 48px 0; }
  a { color: #5bc0eb; }
</style>
</head>
<body>
<div class="wrap">
  <section class="head">
    <h1>Bilet #${ticket.id} — ${escapeHtml(typeLabel)}</h1>
    <dl>
      <dt>Sahip</dt><dd>${escapeHtml(ticket.ownerId)}</dd>
      <dt>Konu</dt><dd>${escapeHtml(ticket.subject ?? '-')}</dd>
      <dt>Acilis</dt><dd>${formatDate(ticket.createdAt)}</dd>
      <dt>Kanal</dt><dd>${escapeHtml(ticket.channelId)}</dd>
    </dl>
  </section>
  ${rows || '<p class="empty">Bu bilette mesaj yok.</p>'}
</div>
</body>
</html>`;
}

export async function collectMessages(channel, max = 500) {
  const collected = [];
  let before;

  while (collected.length < max) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch || batch.size === 0) break;

    for (const message of batch.values()) {
      collected.push(message);
    }

    const last = batch.last?.();
    if (!last) break;
    before = last.id;
  }

  collected.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  return collected;
}

export async function generateTranscript(channel, ticket, typeLabel) {
  const messages = await collectMessages(channel);
  const html = buildTranscriptHtml(messages, ticket, typeLabel);

  fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });
  const filePath = path.join(TRANSCRIPTS_DIR, `ticket-${ticket.id}.html`);
  fs.writeFileSync(filePath, html, 'utf8');

  return { filePath, size: Buffer.byteLength(html), messageCount: messages.length };
}
