import { Client, Collection, GatewayIntentBits, Partials } from 'discord.js';
import { getSettings } from '../db/repos/settings.js';

export class ClanClient extends Client {
  constructor() {
    super({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildInvites,
        GatewayIntentBits.GuildEmojisAndStickers,
        GatewayIntentBits.GuildWebhooks,
      ],
      partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.User],
      allowedMentions: { parse: [] },
    });

    this.commands = new Collection();
    this.prefixCommands = new Collection();
    this.cooldowns = new Map();
    this.voiceSessions = new Map();
    this.settingsCache = new Map();
  }

  settingsFor(guildId) {
    let cached = this.settingsCache.get(guildId);
    if (!cached) {
      cached = getSettings(guildId);
      this.settingsCache.set(guildId, cached);
    }
    return cached;
  }

  refreshSettings(guildId) {
    const fresh = getSettings(guildId);
    this.settingsCache.set(guildId, fresh);
    return fresh;
  }

  invalidateSettings(guildId) {
    this.settingsCache.delete(guildId);
  }
}
