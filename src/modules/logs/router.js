import { MessageFlags } from 'discord.js';
import { getLogChannels } from '../../db/repos/logConfig.js';
import { panel, BRAND } from '../../core/ui/kit.js';
import { queueFor } from '../../core/queue.js';
import { moduleLogger } from '../../core/logger.js';
import { config } from '../../core/config.js';

const log = moduleLogger('logs');

async function resolveLogChannel(guild, kind) {
  const channelId = getLogChannels(guild.id)[kind];
  if (!channelId) return null;

  const cached = guild.channels.cache.get(channelId);
  const channel = cached ?? (await guild.channels.fetch(channelId).catch(() => null));
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    log.warn({ guildId: guild.id, kind, channelId }, 'log kanali kullanilamiyor');
    return null;
  }
  return channel;
}

export async function sendLog(guild, kind, payload) {
  try {
    const channel = await resolveLogChannel(guild, kind);
    if (!channel) return;

    const container = panel({
      accent: payload.accent ?? BRAND.info,
      title: payload.title,
      body: payload.body,
      rawBody: payload.rawBody,
      fields: payload.fields,
      footer: payload.footer ?? `${config.botName} • ${new Date().toLocaleString('tr-TR')}`,
    });

    await queueFor(`log:${channel.id}`, 120).run(() =>
      channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      }),
    );
  } catch (error) {
    log.warn({ err: error, kind }, 'log gonderilemedi');
  }
}

export async function sendFileToLog(guild, kind, title, file) {
  try {
    const channel = await resolveLogChannel(guild, kind);
    if (!channel) return;
    await queueFor(`log:${channel.id}`, 120).run(() =>
      channel.send({ content: title, files: [file], allowedMentions: { parse: [] } }),
    );
  } catch (error) {
    log.warn({ err: error, kind }, 'log dosyasi gonderilemedi');
  }
}
