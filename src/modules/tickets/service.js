import {
  AttachmentBuilder,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import {
  countUserOpenTickets,
  createTicket,
  getTicketType,
  lastTicketAt,
  listTicketTypes,
  nextTicketNumber,
  updateTicket,
  upsertTicketType,
} from '../../db/repos/tickets.js';
import { getSettings, updateSettings } from '../../db/repos/settings.js';
import { UserError } from '../../core/errors.js';
import { BRAND, panel } from '../../core/ui/kit.js';
import { sendFileToLog, sendLog } from '../logs/router.js';
import { generateTranscript } from './transcript.js';
import { ticketIntroPanel, ticketSelectPanel } from './panel.js';
import { createCase } from '../../db/repos/cases.js';
import { config } from '../../core/config.js';

const COOLDOWN_MS = 5 * 60 * 1000;
const MAX_TRANSCRIPT_UPLOAD = 8 * 1024 * 1024;

export const TICKET_EXTRA_ROLE_IDS = [
  '1542645486950027354',
  '1542645483745579118',
  '1542645482323583109',
  '1542645481354698824',
  '1542645467148718180',
  '1570209871444451338',
  '1542645480809304194',
  '1542645479907524618',
  '1570198256552640522',
  '1570198537080143882',
  '1542645465177264218',
];

export const TICKET_MENTION_ROLE_ID = '1571875173873750137';

function extraRoleIds(guild) {
  return [...TICKET_EXTRA_ROLE_IDS, TICKET_MENTION_ROLE_ID].filter((id) => guild.roles.cache.has(id));
}

export const DEFAULT_TICKET_TYPES = [
  { key: 'reklam', label: 'Reklam', emoji: '📣', description: 'Sunucu veya proje reklamı', sort: 0 },
  { key: 'destek', label: 'Genel Destek', emoji: '🎫', description: 'Genel destek ve sorular', sort: 1 },
  { key: 'ekip', label: 'Ekip Alım', emoji: '🤝', description: 'Ekip başvurusu', sort: 2 },
];

function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('tr')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function ensureTicketCategory(guild) {
  const settings = getSettings(guild.id);

  if (settings.ticketCategoryId) {
    const existing = guild.channels.cache.get(settings.ticketCategoryId);
    if (existing && existing.type === ChannelType.GuildCategory) {
      for (const roleId of extraRoleIds(guild)) {
        await existing.permissionOverwrites
          .edit(roleId, {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true,
          })
          .catch(() => undefined);
      }
      return existing.id;
    }
  }

  const botId = guild.client.user?.id;
  const staffRoles = new Set(
    [settings.adminRoleId, ...settings.staffRoleIds, ...extraRoleIds(guild)].filter(
      (value) => !!value,
    ),
  );

  const category = await guild.channels.create({
    name: 'TICKETLAR',
    type: ChannelType.GuildCategory,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      ...[...staffRoles].map((roleId) => ({
        id: roleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      })),
      ...(botId
        ? [
            {
              id: botId,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.ManageMessages,
                PermissionFlagsBits.AttachFiles,
              ],
            },
          ]
        : []),
    ],
    reason: `${config.botName} ticket kategorisi`,
  });

  updateSettings(guild.id, { ticketCategoryId: category.id });
  return category.id;
}

export async function setupTicketPanel(guild, channelId) {
  const settings = getSettings(guild.id);

  let types = listTicketTypes(guild.id);
  if (!types.length) {
    const staffRoleId = settings.staffRoleIds[0] ?? settings.adminRoleId ?? null;
    for (const type of DEFAULT_TICKET_TYPES) {
      upsertTicketType({ guildId: guild.id, staffRoleId, ...type });
    }
    types = listTicketTypes(guild.id);
  }

  const categoryId = await ensureTicketCategory(guild);

  const targetChannelId = channelId ?? settings.ticketPanelChannelId;
  if (!targetChannelId) throw new UserError('Panel icin bir kanal belirt.');

  const targetChannel =
    guild.channels.cache.get(targetChannelId) ??
    (await guild.channels.fetch(targetChannelId).catch(() => null));
  if (!targetChannel || !targetChannel.isTextBased() || targetChannel.isDMBased()) {
    throw new UserError('Panel kanali gecerli bir metin kanali degil.');
  }

  const container = ticketSelectPanel(types);

  if (settings.ticketPanelChannelId === targetChannel.id && settings.ticketPanelMessageId) {
    const existing = await targetChannel.messages
      .fetch(settings.ticketPanelMessageId)
      .catch(() => null);
    if (existing) {
      await existing.edit({ components: [container], flags: MessageFlags.IsComponentsV2 });
      updateSettings(guild.id, { ticketCategoryId: categoryId });
      return { updated: true, channelId: targetChannel.id, typeCount: types.length };
    }
  }

  const message = await targetChannel.send({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  updateSettings(guild.id, {
    ticketCategoryId: categoryId,
    ticketPanelChannelId: targetChannel.id,
    ticketPanelMessageId: message.id,
  });

  return { updated: false, channelId: targetChannel.id, typeCount: types.length };
}

export async function createTicketForMember(opts) {
  const { guild, member } = opts;
  const settings = getSettings(guild.id);

  const type = getTicketType(guild.id, opts.typeKey);
  if (!type) throw new UserError('Gecerli bir bilet turu sec.');

  if (countUserOpenTickets(guild.id, member.id, type.key) > 0) {
    throw new UserError('Bu turde zaten acik bir biletin var.');
  }

  const last = lastTicketAt(guild.id, member.id);
  if (last && Date.now() - last < COOLDOWN_MS) {
    const remaining = Math.ceil((COOLDOWN_MS - (Date.now() - last)) / 60_000);
    throw new UserError(`Cok hizli bilet aciyorsun. ${remaining} dakika sonra tekrar dene.`);
  }

  const categoryId = await ensureTicketCategory(guild);
  const number = nextTicketNumber(guild.id);
  const rawName = `${type.key}-${String(number).padStart(4, '0')}-${member.user.username}`;
  const channelName = slugify(rawName).slice(0, 90) || `ticket-${number}`;

  const botId = guild.client.user?.id;
  const staffIds = new Set(
    [type.staffRoleId, settings.adminRoleId, ...settings.staffRoleIds, ...extraRoleIds(guild)].filter(
      (value) => !!value && guild.roles.cache.has(value),
    ),
  );

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: categoryId,
    topic: `${type.label} | ${member.user.tag} (${member.id})`,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: member.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      },
      ...(botId
        ? [
            {
              id: botId,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.ManageMessages,
                PermissionFlagsBits.AttachFiles,
              ],
            },
          ]
        : []),
      ...[...staffIds].map((roleId) => ({
        id: roleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages,
          PermissionFlagsBits.AttachFiles,
        ],
      })),
    ],
    reason: `Ticket #${number} (${member.user.tag})`,
  });

  const ticket = createTicket({
    guildId: guild.id,
    channelId: channel.id,
    ownerId: member.id,
    type: type.key,
    subject: opts.subject,
    description: opts.description,
  });

  if (guild.roles.cache.has(TICKET_MENTION_ROLE_ID)) {
    await channel
      .send({
        content: `<@&${TICKET_MENTION_ROLE_ID}>`,
        allowedMentions: { roles: [TICKET_MENTION_ROLE_ID] },
      })
      .catch(() => undefined);
  }

  await channel.send({
    components: [ticketIntroPanel(ticket, type)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  createCase({
    guildId: guild.id,
    type: 'TICKET',
    targetId: member.id,
    actorId: member.id,
    reason: `${type.label}: ${opts.subject}`,
    channelId: channel.id,
  });

  await sendLog(guild, 'TICKET', {
    title: 'Bilet acildi',
    accent: BRAND.primary,
    fields: [
      ['Bilet', `#${ticket.id}`],
      ['Kanal', `<#${channel.id}>`],
      ['Sahip', `${member.user.tag} (\`${member.id}\`)`],
      ['Tur', type.label],
      ['Konu', opts.subject],
    ],
  });

  return ticket;
}

export async function claimTicket(guild, ticket, member) {
  if (ticket.claimedBy && ticket.claimedBy !== member.id) {
    throw new UserError(`Bu bilet <@${ticket.claimedBy}> tarafindan ustlenildi.`);
  }

  const nextClaim = ticket.claimedBy === member.id ? null : member.id;
  updateTicket(guild.id, ticket.id, { claimedBy: nextClaim });

  const channel = guild.channels.cache.get(ticket.channelId);
  if (channel && 'setTopic' in channel) {
    const topic = `${ticket.type} | sahip ${ticket.ownerId}${nextClaim ? ` | ustlenen ${nextClaim}` : ''}`;
    await channel.setTopic(topic.slice(0, 1024)).catch(() => undefined);
  }

  return { claimed: !!nextClaim, by: nextClaim };
}

export async function closeTicket(opts) {
  const { guild, ticket } = opts;
  const type = getTicketType(guild.id, ticket.type);
  const reason = opts.reason?.trim() ? opts.reason.trim() : null;

  const channel =
    guild.channels.cache.get(ticket.channelId) ??
    (await guild.channels.fetch(ticket.channelId).catch(() => null));

  let transcriptPath = null;
  let messageCount = 0;
  let uploaded = false;

  if (channel && channel.isTextBased() && !channel.isDMBased()) {
    const transcript = await generateTranscript(channel, ticket, type?.label ?? ticket.type);
    transcriptPath = transcript.filePath;
    messageCount = transcript.messageCount;
    uploaded = transcript.size <= MAX_TRANSCRIPT_UPLOAD;

    if (uploaded) {
      await sendFileToLog(
        guild,
        'TICKET',
        `**Bilet #${ticket.id}** transcripti • ${type?.label ?? ticket.type} • ${messageCount} mesaj`,
        new AttachmentBuilder(transcript.filePath, { name: `ticket-${ticket.id}.html` }),
      );
    } else {
      await sendLog(guild, 'TICKET', {
        title: 'Transcript dosyasi buyuk',
        accent: BRAND.warning,
        body: `Dosya 8MB uzerinde oldugu icin yuklenemedi. Yerel yol: \`${transcript.filePath}\``,
      });
    }
  }

  updateTicket(guild.id, ticket.id, {
    status: 'closed',
    closedAt: Date.now(),
    closedBy: opts.actorId,
    closeReason: reason,
    transcriptPath,
  });

  await sendLog(guild, 'TICKET', {
    title: 'Bilet kapatildi',
    accent: BRAND.danger,
    fields: [
      ['Bilet', `#${ticket.id}`],
      ['Sahip', `<@${ticket.ownerId}>`],
      ['Kapatan', `${opts.actorTag} (\`${opts.actorId}\`)`],
      ['Sebep', reason ?? 'belirtilmedi'],
      ['Mesaj', `${messageCount}`],
    ],
  });

  if (channel && channel.isTextBased() && opts.deleteChannel !== false) {
    await channel
      .send({
        components: [
          panel({
            accent: BRAND.danger,
            title: `Bilet #${ticket.id} kapatildi`,
            body: reason ? `**Sebep:** ${reason}` : 'Bilet kapatildi.',
            footer: 'Kanal 5 saniye icinde silinecek.',
          }),
        ],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      })
      .catch(() => undefined);

    const timer = setTimeout(() => {
      channel.delete('Ticket kapatildi').catch(() => undefined);
    }, 5_000);
    timer.unref?.();
  }

  return { transcriptPath, messageCount, uploaded };
}
