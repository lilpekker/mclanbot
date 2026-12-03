import { MessageFlags } from 'discord.js';
import { BRAND, panel, v2Edit, v2Interaction } from '../../core/ui/kit.js';
import { hasAdminRole } from '../../core/guards.js';
import { getSettings } from '../../db/repos/settings.js';
import { teardownLogChannels } from './setup.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('log-interactions');

export async function handleLogButton(interaction, customId) {
  if (!interaction.inCachedGuild()) return;

  const settings = getSettings(interaction.guildId);
  if (!hasAdminRole(interaction.member, settings)) {
    await interaction
      .reply({ content: 'Bu islem icin yonetici rolune sahip olmalisin.', flags: MessageFlags.Ephemeral })
      .catch(() => undefined);
    return;
  }

  if (customId === 'log:cancel') {
    await interaction
      .update(
        v2Interaction(
          panel({ accent: BRAND.neutral, title: 'Iptal edildi', body: 'Log kanallari korundu.' }),
          true,
        ),
      )
      .catch(() => undefined);
    return;
  }

  if (customId !== 'log:delete') return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);

  try {
    const removed = await teardownLogChannels(interaction.guild, true);
    await interaction.editReply(
      v2Interaction(
        panel({
          accent: BRAND.danger,
          title: 'Loglar silindi',
          fields: [['Silinen kanallar', removed.length ? removed.map((name) => `#${name}`).join(', ') : 'yok']],
        }),
      ),
    );
  } catch (error) {
    log.warn({ err: error }, 'log silme basarisiz');
    await interaction
      .editReply(v2Edit(panel({ accent: BRAND.danger, title: 'Silme basarisiz', body: 'Kanallari elle silmen gerekebilir.' })))
      .catch(() => undefined);
  }
}
