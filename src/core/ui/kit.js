import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { toTurkish } from '../i18n.js';
import { embedColorNumber } from '../config.js';

export const BRAND = {
  primary: embedColorNumber(),
  success: 0x2ecc71,
  danger: 0xe74c3c,
  warning: 0xf1c40f,
  info: 0x3498db,
  neutral: 0x2b2d31,
};

export function text(content) {
  return new TextDisplayBuilder().setContent(toTurkish(content));
}

export function divider(large = false) {
  const separator = new SeparatorBuilder().setDivider(true);
  if (large) separator.setSpacing(SeparatorSpacingSize.Large);
  return separator;
}

export function kvLines(fields) {
  return fields.map(([label, value]) => `**${toTurkish(label)}** ${toTurkish(value)}`).join('\n');
}

export function panel(options) {
  const container = new ContainerBuilder().setAccentColor(options.accent ?? BRAND.primary);

  if (options.thumb) {
    const section = new SectionBuilder().addTextDisplayComponents((td) =>
      td.setContent(`### ${toTurkish(options.title ?? '\u200b')}`),
    );
    section.setThumbnailAccessory((thumb) => thumb.setURL(options.thumb));
    container.addSectionComponents(section);
  } else if (options.title) {
    container.addTextDisplayComponents((td) => td.setContent(`### ${toTurkish(options.title)}`));
  }

  if (options.body) {
    container.addTextDisplayComponents((td) =>
      td.setContent(options.rawBody ? options.body : toTurkish(options.body)),
    );
  }

  if (options.fields?.length) {
    const fields = options.fields;
    container.addTextDisplayComponents((td) => td.setContent(kvLines(fields)));
  }

  if (options.footer) {
    container.addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents((td) => td.setContent(`-# ${toTurkish(options.footer)}`));
  }

  for (const row of options.rows ?? []) {
    container.addActionRowComponents(row);
  }

  return container;
}

export function v2Message(container) {
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  };
}

export function v2Interaction(container, ephemeral = false) {
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
  };
}

export function v2Edit(container) {
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  };
}

export function button(customId, label, style = ButtonStyle.Secondary, emoji) {
  const builder = new ButtonBuilder().setCustomId(customId).setLabel(toTurkish(label)).setStyle(style);
  if (emoji) builder.setEmoji(emoji);
  return builder;
}

export function row(...buttons) {
  return new ActionRowBuilder().addComponents(...buttons);
}

/** Kullaniciya gosterilen basit basarili/hata panelleri. */
export function simplePanel(title, body, accent = BRAND.primary) {
  return panel({ title, body, accent });
}

export function errorPanel(message) {
  return panel({ accent: BRAND.danger, title: 'Bir sorun olustu', body: message });
}
