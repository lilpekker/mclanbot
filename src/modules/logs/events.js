import { AuditLogEvent, ChannelType } from 'discord.js';
import { sendLog } from './router.js';
import { executorLabel, findExecutor, findMemberUpdateExecutor } from './audit.js';
import { archiveAttachments } from './attachments.js';
import { renderDeletedMessages } from './content.js';
import { hasAuditMarker } from '../../db/repos/logConfig.js';
import { BRAND } from '../../core/ui/kit.js';
import { timestamp } from '../../core/time.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('log-events');
const MAX_CONTENT = 1000;
const MAX_BULK_ARCHIVE = 10;

function quote(content) {
  const trimmed = content.slice(0, MAX_CONTENT);
  const lines = trimmed.split('\n').slice(0, 20);
  return lines.map((line) => `> ${line.length ? line : '\u200b'}`).join('\n');
}

function memberLabel(member) {
  const tag = member.user?.tag ?? `Bilinmeyen uye`;
  return `${tag} (\`${member.id}\`)`;
}

function safe(task, name) {
  void task().catch((error) => log.warn({ err: error, name }, 'log olayi islenemedi'));
}

async function handleMessageDelete(message) {
  if (!message.guild) return;
  if (message.author?.bot) return;
  if (message.system) return;

  const content = message.content ?? '';
  const attachments = message.attachments;
  const archived = attachments?.size ? await archiveAttachments(message.id, attachments) : { stored: [], skipped: [] };

  const fields = [
    ['Kanal', `<#${message.channelId}>`],
    ['Yazan', message.author ? `${message.author.tag} (\`${message.author.id}\`)` : 'Bilinmiyor'],
    ['Mesaj ID', `\`${message.id}\``],
  ];

  if (archived.stored.length) {
    fields.push(['Arsivlenen ekler', archived.stored.map((file) => `\`${file.relativePath}\``).join('\n')]);
  }
  if (archived.skipped.length) {
    fields.push(['Arsivlenemeyen', archived.skipped.join(', ')]);
  }

  await sendLog(message.guild, 'MESSAGE', {
    title: 'Mesaj silindi',
    accent: BRAND.danger,
    body: content ? quote(content) : '*İçerik önbellekte yoktu.*',
    rawBody: true,
    fields,
  });
}

async function handleBulkDelete(messages, channelId, guildId) {
  const client = messages.first()?.client;
  if (!client || !guildId) return;
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;

  if (hasAuditMarker(`PURGE:${channelId}`)) return;

  let archivedCount = 0;
  for (const message of messages.values()) {
    if (archivedCount >= MAX_BULK_ARCHIVE) break;
    if (message.author?.bot) continue;
    if (!message.attachments?.size) continue;
    await archiveAttachments(message.id, message.attachments);
    archivedCount += 1;
  }

  await sendLog(guild, 'MESSAGE', {
    title: 'Toplu mesaj silme',
    accent: BRAND.warning,
    body: renderDeletedMessages(messages.values()),
    rawBody: true,
    fields: [
      ['Kanal', `<#${channelId}>`],
      ['Silinen mesaj', `${messages.size}`],
      ['Arsivlenen mesaj', `${archivedCount}`],
    ],
  });
}

async function handleMessageUpdate(oldMessage, newMessage) {
  if (!newMessage.guild) return;
  if (newMessage.author?.bot) return;
  if (oldMessage.partial) return;
  if ((oldMessage.content ?? '') === (newMessage.content ?? '')) return;

  const before = oldMessage.content ?? '';
  const after = newMessage.content ?? '';

  await sendLog(newMessage.guild, 'MESSAGE', {
    title: 'Mesaj duzenlendi',
    accent: BRAND.warning,
    body: `**Önce:**\n${quote(before)}\n**Sonra:**\n${quote(after)}`,
    rawBody: true,
    fields: [
      ['Kanal', `<#${newMessage.channelId}>`],
      ['Yazan', newMessage.author ? `${newMessage.author.tag} (\`${newMessage.author.id}\`)` : 'Bilinmiyor'],
      ['Mesaj', `[git](${newMessage.url})`],
    ],
  });
}

async function handleMemberRemove(member) {
  const guild = member.guild;
  if (hasAuditMarker(`KICK:${member.id}`) || hasAuditMarker(`BAN:${member.id}`)) return;

  const kick = await findExecutor(guild, AuditLogEvent.MemberKick, member.id);
  if (kick) {
    await sendLog(guild, 'MOD', {
      title: 'Üye atıldı',
      accent: BRAND.danger,
      fields: [
        ['Üye', memberLabel(member)],
        ['Yetkili', executorLabel(kick)],
      ],
    });
    return;
  }

  const ban = await findExecutor(guild, AuditLogEvent.MemberBanAdd, member.id);
  if (ban) {
    await sendLog(guild, 'MOD', {
      title: 'Üye banlandı',
      accent: BRAND.danger,
      fields: [
        ['Üye', memberLabel(member)],
        ['Yetkili', executorLabel(ban)],
      ],
    });
    return;
  }

  await sendLog(guild, 'MEMBER', {
    title: 'Uye ayrildi',
    accent: BRAND.warning,
    fields: [
      ['Uye', memberLabel(member)],
      ['Kalan uye', `${guild.memberCount}`],
    ],
  });
}

async function handleMemberUpdate(oldMember, newMember) {
  if (oldMember.partial) return;
  if (hasAuditMarker(`MEMBER_UPDATE:${newMember.id}`)) return;
  const guild = newMember.guild;

  if (oldMember.nickname !== newMember.nickname) {
    await sendLog(guild, 'MEMBER', {
      title: 'Takma ad degisti',
      accent: BRAND.info,
      fields: [
        ['Uye', memberLabel(newMember)],
        ['Once', oldMember.nickname ?? '*yok*'],
        ['Sonra', newMember.nickname ?? '*yok*'],
      ],
    });
  }

  const added = newMember.roles.cache.filter((role) => !oldMember.roles.cache.has(role.id));
  const removed = oldMember.roles.cache.filter((role) => !newMember.roles.cache.has(role.id));
  if (added.size || removed.size) {
    const fields = [['Uye', memberLabel(newMember)]];
    if (added.size) fields.push(['Eklenen roller', added.map((role) => role.name).join(', ')]);
    if (removed.size) fields.push(['Cikarilan roller', removed.map((role) => role.name).join(', ')]);
    await sendLog(guild, 'MEMBER', { title: 'Roller guncellendi', accent: BRAND.info, fields });
  }

  if (oldMember.communicationDisabledUntilTimestamp !== newMember.communicationDisabledUntilTimestamp) {
    const until = newMember.communicationDisabledUntilTimestamp;
    const info = await findExecutor(guild, AuditLogEvent.MemberUpdate, newMember.id);
    const active = !!until && until > Date.now();

    await sendLog(guild, 'MOD', {
      title: active ? 'Zaman aşımı uygulandı' : 'Zaman aşımı kaldırıldı',
      accent: active ? BRAND.danger : BRAND.success,
      fields: [
        ['Üye', memberLabel(newMember)],
        ...(active ? [['Bitiş', timestamp(until)]] : []),
        ['Yetkili', executorLabel(info)],
      ],
    });
  }
}

async function handleVoiceState(oldState, newState) {
  const member = newState.member ?? oldState.member;
  if (!member || member.user.bot) return;
  const guild = newState.guild;

  const channelChanged = oldState.channelId !== newState.channelId;
  const leftVoice = Boolean(oldState.channelId) && !newState.channelId;
  let suppressedLeave = false;

  if (leftVoice) {
    if (hasAuditMarker(`VOICE_DISCONNECT:${member.id}`)) {
      suppressedLeave = true;
    } else {
      const info = await findExecutor(guild, AuditLogEvent.MemberDisconnect, member.id);
      if (info) {
        suppressedLeave = true;
        await sendLog(guild, 'VOICE', {
          title: 'Ses kanalından çıkarıldı',
          accent: BRAND.danger,
          fields: [
            ['Üye', memberLabel(member)],
            ['Kanal', `<#${oldState.channelId}>`],
            ['Yetkili', executorLabel(info)],
          ],
        });
      }
    }
  }

  if (channelChanged && !suppressedLeave) {
    const from = oldState.channelId ? `<#${oldState.channelId}>` : '*yok*';
    const to = newState.channelId ? `<#${newState.channelId}>` : '*yok*';
    const title = !oldState.channelId
      ? 'Sese katıldı'
      : !newState.channelId
        ? 'Sesten ayrıldı'
        : 'Ses kanalı değiştirdi';

    await sendLog(guild, 'VOICE', {
      title,
      accent: !newState.channelId ? BRAND.warning : BRAND.info,
      fields: [
        ['Üye', memberLabel(member)],
        ['Önce', from],
        ['Sonra', to],
      ],
    });
  }

  if (
    Boolean(oldState.serverMute) !== Boolean(newState.serverMute) &&
    !hasAuditMarker(`VOICE_MUTE:${member.id}`)
  ) {
    const info = await findMemberUpdateExecutor(guild, member.id, 'mute', newState.serverMute === true);
    await sendLog(guild, 'VOICE', {
      title: newState.serverMute ? 'Sunucu tarafından susturuldu' : 'Sunucu susturması kaldırıldı',
      accent: newState.serverMute ? BRAND.warning : BRAND.success,
      fields: [
        ['Üye', memberLabel(member)],
        ['Kanal', newState.channelId ? `<#${newState.channelId}>` : '*yok*'],
        ['Yetkili', executorLabel(info)],
      ],
    });
  }

  if (Boolean(oldState.serverDeaf) !== Boolean(newState.serverDeaf)) {
    const info = await findMemberUpdateExecutor(guild, member.id, 'deaf', newState.serverDeaf === true);
    await sendLog(guild, 'VOICE', {
      title: newState.serverDeaf ? 'Sunucu tarafından sağırlaştırıldı' : 'Sunucu sağırlığı kaldırıldı',
      accent: newState.serverDeaf ? BRAND.warning : BRAND.success,
      fields: [
        ['Üye', memberLabel(member)],
        ['Kanal', newState.channelId ? `<#${newState.channelId}>` : '*yok*'],
        ['Yetkili', executorLabel(info)],
      ],
    });
  }
}

export function registerLogEvents(client) {
  client.on('messageDelete', (message) => safe(() => handleMessageDelete(message), 'messageDelete'));

  client.on('messageDeleteBulk', (messages, channel) =>
    safe(
      () => handleBulkDelete(messages, channel.id, channel.guild?.id ?? null),
      'messageDeleteBulk',
    ),
  );

  client.on('messageUpdate', (oldMessage, newMessage) =>
    safe(() => handleMessageUpdate(oldMessage, newMessage), 'messageUpdate'),
  );

  client.on('guildMemberAdd', (member) =>
    safe(
      async () =>
        sendLog(member.guild, 'MEMBER', {
          title: 'Uye katildi',
          accent: BRAND.success,
          fields: [
            ['Uye', memberLabel(member)],
            ['Hesap olusturma', timestamp(member.user.createdTimestamp)],
            ['Uye sayisi', `${member.guild.memberCount}`],
          ],
        }),
      'guildMemberAdd',
    ),
  );

  client.on('guildMemberRemove', (member) => safe(() => handleMemberRemove(member), 'guildMemberRemove'));

  client.on('guildMemberUpdate', (oldMember, newMember) =>
    safe(() => handleMemberUpdate(oldMember, newMember), 'guildMemberUpdate'),
  );

  client.on('voiceStateUpdate', (oldState, newState) =>
    safe(() => handleVoiceState(oldState, newState), 'voiceStateUpdate'),
  );

  client.on('channelCreate', (channel) =>
    safe(
      async () => {
        if (!channel.guild) return;
        await sendLog(channel.guild, 'SERVER', {
          title: 'Kanal olusturuldu',
          accent: BRAND.success,
          fields: [
            ['Kanal', `<#${channel.id}>`],
            ['Tip', `${ChannelType[channel.type] ?? channel.type}`],
          ],
        });
      },
      'channelCreate',
    ),
  );

  client.on('channelDelete', (channel) =>
    safe(
      async () => {
        const guild = channel.guild;
        if (!guild) return;
        if (hasAuditMarker(`CHANNEL_DELETE:${channel.id}`)) return;
        const info = await findExecutor(guild, AuditLogEvent.ChannelDelete, channel.id);
        await sendLog(guild, 'SERVER', {
          title: 'Kanal silindi',
          accent: BRAND.danger,
          fields: [
            ['Kanal', `${channel.name ?? 'bilinmiyor'} (\`${channel.id}\`)`],
            ['Tip', `${ChannelType[channel.type] ?? channel.type}`],
            ['Yetkili', executorLabel(info)],
          ],
        });
      },
      'channelDelete',
    ),
  );

  client.on('channelUpdate', (oldChannel, newChannel) =>
    safe(
      async () => {
        const guild = newChannel.guild;
        if (!guild) return;
        const fields = [['Kanal', `<#${newChannel.id}>`]];

        if (oldChannel.name !== newChannel.name) fields.push(['Ad', `${oldChannel.name} -> ${newChannel.name}`]);
        if ('topic' in newChannel && oldChannel.topic !== newChannel.topic) {
          fields.push(['Konu', `${oldChannel.topic ?? '*yok*'} -> ${newChannel.topic ?? '*yok*'}`]);
        }
        if ('rateLimitPerUser' in newChannel && oldChannel.rateLimitPerUser !== newChannel.rateLimitPerUser) {
          fields.push(['Yavas mod', `${oldChannel.rateLimitPerUser}s -> ${newChannel.rateLimitPerUser}s`]);
        }
        if (fields.length === 1) return;

        await sendLog(guild, 'SERVER', { title: 'Kanal guncellendi', accent: BRAND.info, fields });
      },
      'channelUpdate',
    ),
  );

  client.on('roleCreate', (role) =>
    safe(
      async () =>
        sendLog(role.guild, 'SERVER', {
          title: 'Rol olusturuldu',
          accent: BRAND.success,
          fields: [['Rol', `${role.name} (\`${role.id}\`)`]],
        }),
      'roleCreate',
    ),
  );

  client.on('roleDelete', (role) =>
    safe(
      async () => {
        if (hasAuditMarker(`ROLE_DELETE:${role.id}`)) return;
        const info = await findExecutor(role.guild, AuditLogEvent.RoleDelete, role.id);
        await sendLog(role.guild, 'SERVER', {
          title: 'Rol silindi',
          accent: BRAND.danger,
          fields: [
            ['Rol', `${role.name} (\`${role.id}\`)`],
            ['Yetkili', executorLabel(info)],
          ],
        });
      },
      'roleDelete',
    ),
  );

  client.on('roleUpdate', (oldRole, newRole) =>
    safe(
      async () => {
        const fields = [['Rol', `${newRole.name} (\`${newRole.id}\`)`]];
        if (oldRole.name !== newRole.name) fields.push(['Ad', `${oldRole.name} -> ${newRole.name}`]);
        if (oldRole.hexColor !== newRole.hexColor) fields.push(['Renk', `${oldRole.hexColor} -> ${newRole.hexColor}`]);
        if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) fields.push(['Yetkiler', 'degistirildi']);
        if (fields.length === 1) return;
        await sendLog(newRole.guild, 'SERVER', { title: 'Rol guncellendi', accent: BRAND.info, fields });
      },
      'roleUpdate',
    ),
  );

  client.on('guildUpdate', (oldGuild, newGuild) =>
    safe(
      async () => {
        const fields = [];
        if (oldGuild.name !== newGuild.name) fields.push(['Sunucu adi', `${oldGuild.name} -> ${newGuild.name}`]);
        if (oldGuild.icon !== newGuild.icon) fields.push(['Ikon', 'degistirildi']);
        if (!fields.length) return;
        await sendLog(newGuild, 'SERVER', { title: 'Sunucu guncellendi', accent: BRAND.info, fields });
      },
      'guildUpdate',
    ),
  );

  client.on('inviteCreate', (invite) =>
    safe(
      async () => {
        if (!invite.guild) return;
        await sendLog(invite.guild, 'SERVER', {
          title: 'Davet olusturuldu',
          accent: BRAND.success,
          fields: [
            ['Kod', `\`${invite.code}\``],
            ['Kanal', invite.channel ? `<#${invite.channel.id}>` : '*bilinmiyor*'],
            ['Olusturan', invite.inviter ? `${invite.inviter.tag} (\`${invite.inviter.id}\`)` : '*bilinmiyor*'],
            ['Max kullanim', `${invite.maxUses || 'sinirsiz'}`],
          ],
        });
      },
      'inviteCreate',
    ),
  );

  client.on('inviteDelete', (invite) =>
    safe(
      async () => {
        if (!invite.guild) return;
        await sendLog(invite.guild, 'SERVER', {
          title: 'Davet silindi',
          accent: BRAND.warning,
          fields: [
            ['Kod', `\`${invite.code}\``],
            ['Kanal', invite.channel ? `<#${invite.channel.id}>` : '*bilinmiyor*'],
          ],
        });
      },
      'inviteDelete',
    ),
  );

  client.on('emojiCreate', (emoji) =>
    safe(
      async () =>
        sendLog(emoji.guild, 'SERVER', {
          title: 'Emoji eklendi',
          accent: BRAND.success,
          fields: [['Emoji', `${emoji.name} (\`${emoji.id}\`)`]],
        }),
      'emojiCreate',
    ),
  );

  client.on('emojiDelete', (emoji) =>
    safe(
      async () =>
        sendLog(emoji.guild, 'SERVER', {
          title: 'Emoji silindi',
          accent: BRAND.warning,
          fields: [['Emoji', `${emoji.name} (\`${emoji.id}\`)`]],
        }),
      'emojiDelete',
    ),
  );

  client.on('stickerCreate', (sticker) =>
    safe(
      async () => {
        const guild = sticker.guild;
        if (!guild) return;
        await sendLog(guild, 'SERVER', {
          title: 'Sticker eklendi',
          accent: BRAND.success,
          fields: [['Sticker', `${sticker.name} (\`${sticker.id}\`)`]],
        });
      },
      'stickerCreate',
    ),
  );

  client.on('stickerDelete', (sticker) =>
    safe(
      async () => {
        const guild = sticker.guild;
        if (!guild) return;
        await sendLog(guild, 'SERVER', {
          title: 'Sticker silindi',
          accent: BRAND.warning,
          fields: [['Sticker', `${sticker.name} (\`${sticker.id}\`)`]],
        });
      },
      'stickerDelete',
    ),
  );

  client.on('webhookUpdate', (channel) =>
    safe(
      async () =>
        sendLog(channel.guild, 'SERVER', {
          title: 'Webhook guncellendi',
          accent: BRAND.info,
          fields: [['Kanal', `<#${channel.id}>`]],
        }),
      'webhookUpdate',
    ),
  );
}
