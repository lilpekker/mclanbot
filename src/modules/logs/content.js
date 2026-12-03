const MAX_MESSAGES = 20;
const MAX_LINE = 240;
const MAX_TOTAL = 3000;

export function renderDeletedMessages(messages) {
  const all = [...messages];
  if (!all.length) return '*Mesaj içeriği okunamadı.*';

  const shown = all.slice(0, MAX_MESSAGES);
  const lines = shown.map((message) => {
    const author = message.author?.tag ?? message.author?.username ?? 'Bilinmiyor';
    const content = (message.content ?? '').replace(/\s+/g, ' ').trim();
    const attachments = message.attachments?.size ?? 0;
    const attachmentNote = attachments ? ` [${attachments} ek]` : '';
    const text = content ? content.slice(0, MAX_LINE) : attachmentNote ? '*ek*' : '*boş mesaj*';
    return `**${author}:** ${text}${content ? attachmentNote : ''}`;
  });

  let body = lines.join('\n');
  if (body.length > MAX_TOTAL) {
    body = `${body.slice(0, MAX_TOTAL)}…`;
  }

  const remaining = all.length - shown.length;
  if (remaining > 0) {
    body += `\n-# +${remaining} mesaj daha`;
  }

  return body;
}
