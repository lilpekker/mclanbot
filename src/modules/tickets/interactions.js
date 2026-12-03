import {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} from 'discord.js';
import { getTicket, getTicketType } from '../../db/repos/tickets.js';
import { getSettings } from '../../db/repos/settings.js';
import { hasStaffRole } from '../../core/guards.js';
import { UserError } from '../../core/errors.js';
import { BRAND, errorPanel, panel, v2Edit, v2Interaction } from '../../core/ui/kit.js';
import { toTurkish } from '../../core/i18n.js';
import { moduleLogger } from '../../core/logger.js';
import { claimTicket, closeTicket, createTicketForMember } from './service.js';
import { ticketClaimPanel } from './panel.js';

const log = moduleLogger('ticket-interactions');

async function ephemeralError(interaction, message) {
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply(v2Edit(errorPanel(message))).catch(() => undefined);
  } else {
    await interaction.reply(v2Interaction(errorPanel(message), true)).catch(() => undefined);
  }
}

export async function handleTicketSelect(interaction) {
  if (!interaction.inCachedGuild()) return;
  if (interaction.customId !== 'ticket:open') return;

  const key = interaction.values[0];
  const type = getTicketType(interaction.guildId, key);
  if (!type) {
    await ephemeralError(interaction, 'Gecerli bir bilet turu sec.');
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`ticket:create:${key}`)
    .setTitle(toTurkish(`${type.label} bileti`).slice(0, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('subject')
          .setLabel(toTurkish('Konu'))
          .setStyle(TextInputStyle.Short)
          .setMaxLength(100)
          .setRequired(true)
          .setPlaceholder(toTurkish('Kisa bir baslik yaz')),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('description')
          .setLabel(toTurkish('Aciklama'))
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(1000)
          .setRequired(true)
          .setPlaceholder(toTurkish('Durumu detayli anlat')),
      ),
    );

  await interaction.showModal(modal);
}

export async function handleTicketButton(interaction, customId) {
  if (!interaction.inCachedGuild()) return;

  const [, action, rawId] = customId.split(':');
  const ticketId = Number(rawId);
  if (!Number.isFinite(ticketId)) return;

  const ticket = getTicket(interaction.guildId, ticketId);
  if (!ticket || ticket.channelId !== interaction.channelId) {
    await ephemeralError(interaction, 'Bu kanala ait bir bilet bulunamadi.');
    return;
  }

  const settings = getSettings(interaction.guildId);
  const isStaff = hasStaffRole(interaction.member, settings);

  if (action === 'claim') {
    if (!isStaff) {
      await ephemeralError(interaction, 'Bu bilet sadece yetkililer tarafindan ustlenilebilir.');
      return;
    }
    const result = await claimTicket(interaction.guild, ticket, interaction.member);
    await interaction.reply(v2Interaction(ticketClaimPanel(ticket, result.by), true)).catch(() => undefined);
    return;
  }

  if (action === 'call') {
    const type = getTicketType(interaction.guildId, ticket.type);
    const roleIds = [...new Set([type?.staffRoleId, settings.adminRoleId, ...settings.staffRoleIds].filter(Boolean))];

    if (!roleIds.length) {
      await ephemeralError(interaction, 'Yetkili rolu tanimli degil. Once `/kurulum` yap.');
      return;
    }

    await interaction
      .reply({
        content: toTurkish(`Yetkili cagrildi: ${roleIds.map((roleId) => `<@&${roleId}>`).join(' ')}`),
        allowedMentions: { roles: roleIds },
      })
      .catch(() => undefined);
    return;
  }

  if (action === 'add') {
    if (!isStaff) {
      await ephemeralError(interaction, 'Sadece yetkililer uye ekleyebilir.');
      return;
    }

    const menu = new UserSelectMenuBuilder()
      .setCustomId(`ticket:adduser:${ticket.id}`)
      .setPlaceholder(toTurkish('Eklenecek uyeyi sec'))
      .setMinValues(1)
      .setMaxValues(1);

    await interaction
      .reply({
        components: [new ActionRowBuilder().addComponents(menu)],
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => undefined);
    return;
  }

  if (action === 'close') {
    if (!isStaff && interaction.user.id !== ticket.ownerId) {
      await ephemeralError(interaction, 'Bu bileti kapatma yetkin yok.');
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`ticket:closemodal:${ticket.id}`)
      .setTitle(toTurkish(`Bilet #${ticket.id} kapat`))
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('reason')
            .setLabel(toTurkish('Kapatma sebebi (opsiyonel)'))
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(500)
            .setRequired(false),
        ),
      );

    await interaction.showModal(modal);
  }
}

export async function handleTicketUserSelect(interaction) {
  if (!interaction.inCachedGuild()) return;

  const parts = interaction.customId.split(':');
  if (parts[0] !== 'ticket' || parts[1] !== 'adduser') return;

  const ticketId = Number(parts[2]);
  const ticket = getTicket(interaction.guildId, ticketId);
  if (!ticket || ticket.channelId !== interaction.channelId) {
    await ephemeralError(interaction, 'Bilet bulunamadi.');
    return;
  }

  const settings = getSettings(interaction.guildId);
  if (!hasStaffRole(interaction.member, settings)) {
    await ephemeralError(interaction, 'Sadece yetkililer uye ekleyebilir.');
    return;
  }

  const userId = interaction.values[0];
  const channel = interaction.channel;
  if (typeof channel?.permissionOverwrites?.edit !== 'function') {
    await ephemeralError(interaction, 'Bu kanalda izin duzenlenemiyor.');
    return;
  }

  try {
    await channel.permissionOverwrites.edit(userId, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      AttachFiles: true,
    });
  } catch {
    await ephemeralError(interaction, 'Uye eklenemedi. Bot izinlerini kontrol et.');
    return;
  }

  await interaction
    .update({
      content: toTurkish(`✅ <@${userId}> bilete eklendi.`),
      components: [],
    })
    .catch(() => undefined);
}

export async function handleTicketModal(interaction, customId) {
  if (!interaction.inCachedGuild()) return;

  const parts = customId.split(':');

  if (parts[1] === 'closemodal') {
    const ticketId = Number(parts[2]);
    const ticket = getTicket(interaction.guildId, ticketId);
    if (!ticket || ticket.channelId !== interaction.channelId) {
      await ephemeralError(interaction, 'Bilet bulunamadi.');
      return;
    }

    const settings = getSettings(interaction.guildId);
    const isStaff = hasStaffRole(interaction.member, settings);
    if (!isStaff && interaction.user.id !== ticket.ownerId) {
      await ephemeralError(interaction, 'Bu bileti kapatma yetkin yok.');
      return;
    }

    const reason = interaction.fields.getTextInputValue('reason') || null;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);

    try {
      const result = await closeTicket({
        guild: interaction.guild,
        ticket,
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        reason,
      });

      await interaction.editReply(
        v2Interaction(
          panel({
            accent: BRAND.success,
            title: `Bilet #${ticket.id} kapatildi`,
            fields: [
              ['Mesaj', `${result.messageCount}`],
              ['Transcript', result.uploaded ? 'ticket-log kanalina gonderildi' : '8MB uzeri, yerel kayit'],
            ],
          }),
        ),
      );
    } catch (error) {
      log.warn({ err: error, ticketId: ticket.id }, 'bilet kapatilamadi');
      await interaction
        .editReply(v2Edit(errorPanel('Bilet kapatilirken bir hata olustu.')))
        .catch(() => undefined);
    }
    return;
  }

  if (parts[1] !== 'create') return;

  const typeKey = parts[2];
  const subject = interaction.fields.getTextInputValue('subject').trim();
  const description = interaction.fields.getTextInputValue('description').trim();

  if (!subject) {
    await ephemeralError(interaction, 'Konu bos olamaz.');
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);

  try {
    const ticket = await createTicketForMember({
      guild: interaction.guild,
      member: interaction.member,
      typeKey,
      subject,
      description,
    });

    await interaction.editReply(
      v2Interaction(
        panel({
          accent: BRAND.success,
          title: 'Bilet acildi',
          fields: [
            ['Bilet', `#${ticket.id}`],
            ['Kanal', `<#${ticket.channelId}>`],
          ],
          footer: 'Yetkililer bilgilendirildi.',
        }),
      ),
    );
  } catch (error) {
    if (error instanceof UserError) {
      await interaction.editReply(v2Edit(errorPanel(error.message))).catch(() => undefined);
      return;
    }
    log.warn({ err: error, typeKey }, 'bilet acilamadi');
    await interaction
      .editReply(v2Edit(errorPanel('Bilet acilirken bir hata olustu.')))
      .catch(() => undefined);
  }
}
