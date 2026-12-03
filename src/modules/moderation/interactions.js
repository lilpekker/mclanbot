import { ButtonStyle, MessageFlags } from 'discord.js';
import { buildHistoryPanel } from './commands.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('moderation-interactions');

export async function handleHistoryButton(interaction, userId, page) {
  if (!interaction.inCachedGuild()) return;

  const safePage = Number.isFinite(page) ? page : 0;

  try {
    await interaction.update({
      components: [buildHistoryPanel(interaction.guildId, userId, safePage)],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    log.warn({ err: error }, 'gecmis sayfalama guncellenemedi');
  }
}

export const historyButtonStyle = ButtonStyle.Secondary;
