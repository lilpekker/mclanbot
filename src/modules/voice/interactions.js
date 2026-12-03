import { MessageFlags } from 'discord.js';
import { BRAND, panel, v2Interaction } from '../../core/ui/kit.js';
import { buildLeaderboardPanel, normalizePeriod } from './commands.js';

export async function handleSestopButton(interaction, customId) {
  if (!interaction.inCachedGuild()) return;

  const client = interaction.client;
  const parts = customId.split(':');
  const period = normalizePeriod(parts[2] ?? 'hafta');
  const rawLimit = Number(parts[3] ?? 10);
  const limit = Math.min(25, Math.max(5, Number.isFinite(rawLimit) ? rawLimit : 10));

  const cooldownKey = `sestop:${interaction.user.id}`;
  const until = client.cooldowns.get(cooldownKey) ?? 0;
  if (Date.now() < until) {
    await interaction
      .reply(
        v2Interaction(
          panel({ accent: BRAND.warning, title: 'Biraz bekle', body: 'Siralama 30 saniyede bir yenilenebilir.' }),
          true,
        ),
      )
      .catch(() => undefined);
    return;
  }
  client.cooldowns.set(cooldownKey, Date.now() + 30_000);

  await interaction
    .update({
      components: [buildLeaderboardPanel(client, interaction.guildId, period, limit, interaction.user.id)],
      flags: MessageFlags.IsComponentsV2,
    })
    .catch(() => undefined);
}
