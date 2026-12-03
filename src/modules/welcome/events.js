import { MessageFlags } from 'discord.js';
import {
  DEFAULT_GOODBYE_TEMPLATE,
  DEFAULT_WELCOME_TEMPLATE,
  getSettings,
} from '../../db/repos/settings.js';
import { BRAND, panel } from '../../core/ui/kit.js';
import { timestamp } from '../../core/time.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('welcome');

const DEFAULT_AUTO_ROLE_ID = '1542645488644395119';

function renderTemplate(template, member) {
  const user = member.user;
  return template
    .replaceAll('{user}', user?.tag ?? member.id)
    .replaceAll('{mention}', `<@${member.id}>`)
    .replaceAll('{id}', member.id)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{memberCount}', String(member.guild.memberCount))
    .replaceAll('{createdAt}', timestamp(user?.createdTimestamp ?? Date.now(), 'd'));
}

export function registerWelcomeEvents(client) {
  client.on('guildMemberAdd', async (member) => {
    try {
      const settings = getSettings(member.guild.id);

      const autoRoleId = settings.autoRoleId ?? DEFAULT_AUTO_ROLE_ID;
      if (autoRoleId) {
        const role = member.guild.roles.cache.get(autoRoleId);
        if (role) await member.roles.add(role, 'Otomatik rol').catch(() => undefined);
      }

      const welcomeChannelId = settings.welcomeChannelId ?? settings.goodbyeChannelId;
      if (!welcomeChannelId) return;

      const channel =
        member.guild.channels.cache.get(welcomeChannelId) ??
        (await member.guild.channels.fetch(welcomeChannelId).catch(() => null));

      if (!channel || !channel.isTextBased() || channel.isDMBased()) return;

      const template = settings.welcomeTemplate ?? DEFAULT_WELCOME_TEMPLATE;

      await channel.send({
        components: [
          panel({
            accent: BRAND.success,
            title: 'Aramiza hos geldin!',
            thumb: member.user?.displayAvatarURL({ size: 128 }),
            body: renderTemplate(template, member),
            fields: [
              ['Hesap', timestamp(member.user?.createdTimestamp ?? Date.now(), 'd')],
              ['Uye sayisi', `${member.guild.memberCount}`],
            ],
          }),
        ],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: [member.id] },
      });
    } catch (error) {
      log.warn({ err: error }, 'karsilama gonderilemedi');
    }
  });

  client.on('guildMemberRemove', async (member) => {
    try {
      const settings = getSettings(member.guild.id);
      const goodbyeChannelId = settings.goodbyeChannelId ?? settings.welcomeChannelId;
      if (!goodbyeChannelId) return;

      const channel =
        member.guild.channels.cache.get(goodbyeChannelId) ??
        (await member.guild.channels.fetch(goodbyeChannelId).catch(() => null));

      if (!channel || !channel.isTextBased() || channel.isDMBased()) return;

      const template = settings.goodbyeTemplate ?? DEFAULT_GOODBYE_TEMPLATE;

      await channel.send({
        components: [
          panel({
            accent: BRAND.warning,
            title: 'Gule gule',
            thumb: member.user?.displayAvatarURL({ size: 128 }),
            body: renderTemplate(template, member),
            fields: [['Kalan uye', `${member.guild.memberCount}`]],
          }),
        ],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      log.warn({ err: error }, 'veda mesaji gonderilemedi');
    }
  });
}
