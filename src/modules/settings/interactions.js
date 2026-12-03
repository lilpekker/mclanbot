import {
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  MessageFlags,
  RoleSelectMenuBuilder,
} from 'discord.js';
import { BRAND, panel, v2Interaction } from '../../core/ui/kit.js';
import { toTurkish } from '../../core/i18n.js';
import { updateSettings } from '../../db/repos/settings.js';
import { setupLogChannels } from '../logs/setup.js';
import { setupTicketPanel } from '../tickets/service.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('setup-interactions');

function save(interaction, patch) {
  const guildId = interaction.guildId;
  if (!guildId) return;
  updateSettings(guildId, patch);
  interaction.client.refreshSettings(guildId);
}

export async function handleSetupButton(interaction, customId) {
  if (!interaction.inCachedGuild()) return;

  if (customId === 'setup:select:admin') {
    const menu = new RoleSelectMenuBuilder()
      .setCustomId('setup:role:admin')
      .setPlaceholder(toTurkish('Yonetici rolunu sec'))
      .setMinValues(1)
      .setMaxValues(1);
    await interaction.reply({
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (customId === 'setup:select:staff') {
    const menu = new RoleSelectMenuBuilder()
      .setCustomId('setup:role:staff')
      .setPlaceholder(toTurkish('Yetkili rollerini sec (birden fazla)'))
      .setMinValues(1)
      .setMaxValues(5);
    await interaction.reply({
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (customId === 'setup:select:autorole') {
    const menu = new RoleSelectMenuBuilder()
      .setCustomId('setup:role:autorole')
      .setPlaceholder(toTurkish('Otomatik verilecek rolu sec'))
      .setMinValues(1)
      .setMaxValues(1);
    await interaction.reply({
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const channelTargets = {
    'setup:select:welcome': { id: 'setup:channel:welcome', placeholder: 'Karşılama kanalını seç (hoş geldin + güle güle)' },
    'setup:select:goodbye': { id: 'setup:channel:welcome', placeholder: 'Karşılama kanalını seç (hoş geldin + güle güle)' },
    'setup:select:ticketcat': { id: 'setup:channel:ticketcat', placeholder: 'Ticket kategorisini seç' },
  };

  const channelTarget = channelTargets[customId];
  if (channelTarget) {
    const menu = new ChannelSelectMenuBuilder()
      .setCustomId(channelTarget.id)
      .setPlaceholder(toTurkish(channelTarget.placeholder))
      .setMinValues(1)
      .setMaxValues(1);
    await interaction.reply({
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (customId === 'setup:log') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);
    try {
      const result = await setupLogChannels(interaction.guild, interaction.user.id);
      await interaction.editReply(
        v2Interaction(
          panel({
            accent: BRAND.success,
            title: 'Loglar kuruldu',
            body: `Olusturulan: ${result.created.length ? result.created.map((name) => `#${name}`).join(', ') : 'yok'}\nKorunan: ${result.reused.length ? result.reused.map((name) => `#${name}`).join(', ') : 'yok'}`,
          }),
        ),
      );
    } catch (error) {
      log.warn({ err: error }, 'setup log kurulumu basarisiz');
      await interaction
        .editReply(
          v2Interaction(
            panel({ accent: BRAND.danger, title: 'Log kurulumu basarisiz', body: error.message }),
          ),
        )
        .catch(() => undefined);
    }
    return;
  }

  if (customId === 'setup:ticketpanel') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);
    try {
      const result = await setupTicketPanel(interaction.guild, interaction.channelId);
      await interaction.editReply(
        v2Interaction(
          panel({
            accent: BRAND.success,
            title: 'Ticket paneli hazır',
            fields: [
              ['Kanal', `<#${result.channelId}>`],
              ['İşlem', result.updated ? 'Mevcut panel güncellendi' : 'Yeni panel gönderildi'],
              ['Bilet türü', `${result.typeCount}`],
            ],
          }),
        ),
      );
    } catch (error) {
      log.warn({ err: error }, 'ticket paneli kurulamadi');
      await interaction
        .editReply(
          v2Interaction(panel({ accent: BRAND.danger, title: 'Panel kurulamadı', body: error.message })),
        )
        .catch(() => undefined);
    }
    return;
  }

  if (customId === 'setup:help') {
    await interaction.reply(
      v2Interaction(
        panel({
          accent: BRAND.info,
          title: 'Kurulum nasıl işler?',
          body: [
            '1. **Yönetici rolü** opsiyonel: seçersen sadece o rol (ve Administrator izni olanlar) komutları kullanır ve logları görür.',
            '2. **Yetkili rolleri**: ceza komutları, ticket üstlenme ve bilet listesi için.',
            '3. **Karşılama kanalı**: hoş geldin ve güle güle mesajları tek kanala gider.',
            '4. **Loglar**: `/logkur` ile 6 kanal en alta oluşturulur.',
            '5. **Ticket**: önce kategori seç, sonra "Ticket Paneli Kur" butonuna bas.',
          ].join('\n'),
          footer: 'Komutların tam listesi: /yardim',
        }),
        true,
      ),
    );
  }
}

export async function handleSetupSelect(interaction, customId) {
  if (!interaction.inCachedGuild()) return;

  const parts = customId.split(':');
  const kind = parts[1];
  const target = parts[2];
  const values = interaction.values;

  if (kind === 'role') {
    if (target === 'admin') {
      save(interaction, { adminRoleId: values[0] });
      await interaction
        .update({ content: toTurkish(`✅ Yonetici rolu kaydedildi: <@&${values[0]}>`), components: [] })
        .catch(() => undefined);
      return;
    }

    if (target === 'staff') {
      save(interaction, { staffRoleIds: values });
      await interaction
        .update({ content: toTurkish(`✅ Yetkili rolleri kaydedildi: ${values.map((id) => `<@&${id}>`).join(', ')}`), components: [] })
        .catch(() => undefined);
      return;
    }

    if (target === 'autorole') {
      save(interaction, { autoRoleId: values[0] });
      await interaction
        .update({ content: toTurkish(`✅ Otomatik rol kaydedildi: <@&${values[0]}>`), components: [] })
        .catch(() => undefined);
    }
    return;
  }

  if (kind === 'channel') {
    if (target === 'welcome' || target === 'goodbye') {
      save(interaction, { welcomeChannelId: values[0], goodbyeChannelId: values[0] });
      await interaction
        .update({ content: toTurkish(`✅ Karşılama kanalı kaydedildi (hoş geldin + güle güle): <#${values[0]}>`), components: [] })
        .catch(() => undefined);
      return;
    }

    if (target === 'ticketcat') {
      save(interaction, { ticketCategoryId: values[0] });
      log.debug({ guildId: interaction.guildId, categoryId: values[0] }, 'ticket kategorisi guncellendi');
      await interaction
        .update({
          content: toTurkish(`✅ Ticket kategorisi kaydedildi: <#${values[0]}>\nPanel için "Ticket Paneli Kur" butonuna bas veya \`/ticketkur\` çalıştır.`),
          components: [],
        })
        .catch(() => undefined);
    }
  }
}
