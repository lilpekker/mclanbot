import { ChannelType, PermissionFlagsBits } from 'discord.js';
import {
  LOG_CHANNEL_NAMES,
  LOG_KINDS,
  LOG_KIND_LABELS,
  clearLogChannels,
  getLogChannels,
  setLogChannel,
} from '../../db/repos/logConfig.js';
import { getSettings, updateSettings } from '../../db/repos/settings.js';
import { config } from '../../core/config.js';

const LOG_TOPICS = {
  MOD: 'Moderasyon islemleri: cezalar, kilitler, uyari tirmandirmalari',
  MEMBER: 'Uye giris/cikis, rol degisiklikleri, timeout hareketleri',
  MESSAGE: 'Silinen ve duzenlenen mesajlar (ekler arsivlenir)',
  VOICE: 'Ses kanali hareketleri',
  SERVER: 'Kanal, rol, emoji, davet ve sunucu degisiklikleri',
  TICKET: 'Ticket acilis, ustlenme ve transcript kayitlari',
};

const ADMIN_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
];

const BOT_ALLOW = [...ADMIN_ALLOW, PermissionFlagsBits.ManageChannels];

function buildOverwrites(guild, adminRoleId) {
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
  ];

  if (adminRoleId) {
    overwrites.push({ id: adminRoleId, allow: ADMIN_ALLOW });
  }

  const botId = guild.client.user?.id;
  if (botId) {
    overwrites.push({ id: botId, allow: BOT_ALLOW });
  }

  return overwrites;
}

async function refreshAdminOverwrite(channel, adminRoleId) {
  if (!adminRoleId) return false;

  const target = channel;
  if (typeof target.permissionOverwrites?.edit !== 'function') return false;

  try {
    await target.permissionOverwrites.edit(adminRoleId, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      EmbedLinks: true,
      AttachFiles: true,
    });
    return true;
  } catch {
    return false;
  }
}

export async function setupLogChannels(guild, actorId) {
  const settings = getSettings(guild.id);
  const adminRoleId = settings.adminRoleId;
  const overwrites = buildOverwrites(guild, adminRoleId);

  let category = null;
  if (settings.logCategoryId) {
    const existing = guild.channels.cache.get(settings.logCategoryId);
    if (existing && existing.type === ChannelType.GuildCategory) {
      category = existing;
    }
  }

  let categoryCreated = false;
  if (!category) {
    const categories = [...guild.channels.cache.values()].filter(
      (channel) => channel.type === ChannelType.GuildCategory,
    );
    const position = categories.length
      ? Math.max(...categories.map((channel) => channel.position)) + 1
      : 0;

    category = await guild.channels.create({
      name: `${config.botName.toUpperCase()} LOGS`,
      type: ChannelType.GuildCategory,
      position,
      permissionOverwrites: overwrites,
      reason: `${config.botName} log kurulumu (${actorId})`,
    });
    categoryCreated = true;
  }

  updateSettings(guild.id, { logCategoryId: category.id });

  let roleRefreshed = await refreshAdminOverwrite(category, adminRoleId);
  if (categoryCreated) roleRefreshed = !!adminRoleId;

  const current = getLogChannels(guild.id);
  const created = [];
  const reused = [];

  for (const kind of LOG_KINDS) {
    const existingId = current[kind];
    if (existingId) {
      const existing = guild.channels.cache.get(existingId);
      if (existing) {
        const refreshed = await refreshAdminOverwrite(existing, adminRoleId);
        roleRefreshed = roleRefreshed || refreshed;
        reused.push(existing.name);
        continue;
      }
    }

    const channel = await guild.channels.create({
      name: LOG_CHANNEL_NAMES[kind],
      type: ChannelType.GuildText,
      parent: category.id,
      topic: LOG_TOPICS[kind],
      permissionOverwrites: overwrites,
      reason: `${config.botName} log kurulumu (${actorId})`,
    });
    setLogChannel(guild.id, kind, channel.id);
    created.push(channel.name);
  }

  return { created, reused, categoryName: category.name, categoryCreated, roleRefreshed };
}

export async function teardownLogChannels(guild, deleteChannels = true) {
  const current = getLogChannels(guild.id);
  const removed = [];

  for (const kind of LOG_KINDS) {
    const channelId = current[kind];
    if (!channelId) continue;

    const channel = guild.channels.cache.get(channelId);
    if (channel) {
      if (deleteChannels) {
        await channel.delete(`${config.botName} log temizligi`).catch(() => undefined);
      }
      removed.push(channel.name);
    }
  }

  clearLogChannels(guild.id);

  const settings = getSettings(guild.id);
  if (settings.logCategoryId) {
    const category = guild.channels.cache.get(settings.logCategoryId);
    if (category && category.type === ChannelType.GuildCategory && category.children.cache.size === 0) {
      await category.delete(`${config.botName} log temizligi`).catch(() => undefined);
      updateSettings(guild.id, { logCategoryId: null });
    }
  }

  return removed;
}

export function logStatus(guildId) {
  const current = getLogChannels(guildId);
  return LOG_KINDS.map((kind) => ({
    kind,
    label: LOG_KIND_LABELS[kind],
    channelId: current[kind],
  }));
}
