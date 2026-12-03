import { MessageFlags } from 'discord.js';

function toBody(payload) {
  const body = {};
  if (payload.content) body.content = payload.content;
  if (payload.components?.length) {
    body.components = payload.components;
    body.flags = MessageFlags.IsComponentsV2;
  }
  if (payload.files?.length) body.files = payload.files;
  if (payload.allowedMentions) body.allowedMentions = payload.allowedMentions;
  return body;
}

function normalize(payload) {
  return typeof payload === 'string' ? { content: payload } : payload;
}

export class Context {
  constructor(client, guild, channel, member, args, settings, logger, source, interaction, message) {
    this.client = client;
    this.guild = guild;
    this.channel = channel;
    this.member = member;
    this.args = args;
    this.settings = settings;
    this.logger = logger;
    this.source = source;
    this.interaction = interaction;
    this.message = message;
  }

  async defer(ephemeral = true) {
    if (!this.interaction) return;
    if (this.interaction.deferred || this.interaction.replied) return;
    await this.interaction.deferReply({ flags: ephemeral ? MessageFlags.Ephemeral : undefined });
  }

  async reply(payload) {
    const normalized = normalize(payload);
    const body = toBody(normalized);

    if (this.interaction) {
      const alreadyResponded = this.interaction.deferred || this.interaction.replied;
      if (alreadyResponded) {
        return this.interaction.editReply(body);
      }
      const ephemeral = normalized.ephemeral ?? false;
      if (ephemeral) {
        body.flags = (body.flags ?? 0) | MessageFlags.Ephemeral;
      }
      return this.interaction.reply(body);
    }

    if (!this.message) throw new Error('Mesaj baglami yok');
    return this.message.reply({
      ...body,
      allowedMentions: normalized.allowedMentions ?? { parse: [] },
    });
  }

  async edit(payload) {
    const body = toBody(normalize(payload));
    if (this.interaction?.deferred || this.interaction?.replied) {
      return this.interaction.editReply(body);
    }
    return this.reply(payload);
  }
}
