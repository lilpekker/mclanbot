import { MessageFlags } from 'discord.js';
import { handleSlashCommand } from '../core/dispatch.js';
import { moduleLogger } from '../core/logger.js';
import { errorPanel } from '../core/ui/kit.js';
import {
  handleTicketButton,
  handleTicketModal,
  handleTicketSelect,
  handleTicketUserSelect,
} from '../modules/tickets/interactions.js';
import { handleLogButton } from '../modules/logs/interactions.js';
import { handleHistoryButton } from '../modules/moderation/interactions.js';
import { handleSestopButton } from '../modules/voice/interactions.js';
import { handleSetupButton, handleSetupSelect } from '../modules/settings/interactions.js';

const log = moduleLogger('interaction');

export function registerInteractionEvents(client) {
  client.on('interactionCreate', (interaction) => {
    void (async () => {
      try {
        if (interaction.isChatInputCommand()) {
          await handleSlashCommand(client, interaction);
          return;
        }

        if (interaction.isButton()) {
          const id = interaction.customId;
          if (id.startsWith('ticket:')) return await handleTicketButton(interaction, id);
          if (id.startsWith('history:')) {
            const [, userId, page] = id.split(':');
            return await handleHistoryButton(interaction, userId, Number(page ?? 0));
          }
          if (id.startsWith('log:')) return await handleLogButton(interaction, id);
          if (id.startsWith('sestop:')) return await handleSestopButton(interaction, id);
          if (id.startsWith('setup:')) return await handleSetupButton(interaction, id);
          return;
        }

        if (interaction.isStringSelectMenu()) {
          if (interaction.customId === 'ticket:open') return await handleTicketSelect(interaction);
          return;
        }

        if (interaction.isUserSelectMenu()) {
          if (interaction.customId.startsWith('ticket:')) return await handleTicketUserSelect(interaction);
          return;
        }

        if (interaction.isRoleSelectMenu() || interaction.isChannelSelectMenu()) {
          if (interaction.customId.startsWith('setup:')) {
            return await handleSetupSelect(interaction, interaction.customId);
          }
          return;
        }

        if (interaction.isModalSubmit()) {
          if (interaction.customId.startsWith('ticket:')) {
            return await handleTicketModal(interaction, interaction.customId);
          }
        }
      } catch (error) {
        log.error(
          { err: error, customId: 'customId' in interaction ? interaction.customId : undefined },
          'etkilesim islenemedi',
        );

        const payload = {
          components: [errorPanel('Bir hata olustu. Durum loglara yazildi.')],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        };

        try {
          if (!interaction.isRepliable()) return;
          if (interaction.deferred || interaction.replied) {
            await interaction.editReply(payload);
          } else {
            await interaction.reply(payload);
          }
        } catch {
          // etkilesim artik gecerli degil
        }
      }
    })();
  });
}
