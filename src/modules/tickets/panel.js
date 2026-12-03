import {
  ActionRowBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { BRAND, button, panel, row } from '../../core/ui/kit.js';
import { toTurkish } from '../../core/i18n.js';
import { config } from '../../core/config.js';

export function ticketSelectPanel(types) {
  const select = new StringSelectMenuBuilder()
    .setCustomId('ticket:open')
    .setPlaceholder(toTurkish('Bilet turu sec...'))
    .setMinValues(1)
    .setMaxValues(1);

  for (const type of types) {
    const option = new StringSelectMenuOptionBuilder()
      .setLabel(toTurkish(type.label))
      .setValue(type.key)
      .setDescription(toTurkish((type.description ?? 'Destek talebi').slice(0, 100)));
    if (type.emoji && /\p{Extended_Pictographic}/u.test(type.emoji)) {
      option.setEmoji(type.emoji);
    }
    select.addOptions(option);
  }

  return panel({
    accent: BRAND.primary,
    title: 'Destek sistemi',
    body: 'Asagidaki menuden bilet turunu sec. Sana ozel bir kanal acilacak ve yetkililer bilgilendirilecek.',
    fields: types.map((type) => [
      `${type.emoji ? `${type.emoji} ` : ''}${type.label}`,
      type.description ?? '',
    ]),
    rows: [new ActionRowBuilder().addComponents(select)],
    footer: 'Gereksiz bilet acmak cezai islem gerektirir.',
  });
}

export function ticketIntroPanel(ticket, type) {
  return panel({
    accent: BRAND.primary,
    title: `Bilet #${ticket.id} • ${type.label}`,
    body: `**Konu:** ${ticket.subject ?? '-'}\n${ticket.description ?? ''}`,
    fields: [
      ['Sahip', `<@${ticket.ownerId}>`],
      ['Tur', `${type.emoji ? `${type.emoji} ` : ''}${type.label}`],
      ['Durum', 'Acik'],
    ],
    rows: [
      row(
        button(`ticket:claim:${ticket.id}`, 'Ustlen', ButtonStyle.Primary),
        button(`ticket:add:${ticket.id}`, 'Uye Ekle', ButtonStyle.Secondary),
        button(`ticket:close:${ticket.id}`, 'Kapat', ButtonStyle.Danger),
      ),
    ],
    footer: `${config.botName} • Yetkili ekibi en kisa surede donecek.`,
  });
}

export function ticketClaimPanel(ticket, claimedBy) {
  return panel({
    accent: claimedBy ? BRAND.success : BRAND.neutral,
    title: claimedBy ? 'Bilet ustlenildi' : 'Ustlenme birakildi',
    fields: [
      ['Bilet', `#${ticket.id}`],
      ['Yetkili', claimedBy ? `<@${claimedBy}>` : 'yok'],
    ],
  });
}

export function ticketClosedPanel(ticket, reason) {
  return panel({
    accent: BRAND.danger,
    title: `Bilet #${ticket.id} kapatildi`,
    body: reason ? `**Sebep:** ${reason}` : 'Bilet kapatildi.',
    footer: 'Kanal 5 saniye icinde silinecek. Transcript log kanalina gonderildi.',
  });
}
