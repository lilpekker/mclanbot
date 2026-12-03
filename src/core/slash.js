import { SlashCommandBuilder } from 'discord.js';
import { toTurkish } from './i18n.js';

function addOption(builder, option) {
  const required = Boolean(option.required);

  switch (option.type) {
    case 'user':
      builder.addUserOption((opt) => opt.setName(option.name).setDescription(toTurkish(option.description)).setRequired(required));
      return;
    case 'channel':
      builder.addChannelOption((opt) =>
        opt.setName(option.name).setDescription(toTurkish(option.description)).setRequired(required),
      );
      return;
    case 'role':
      builder.addRoleOption((opt) => opt.setName(option.name).setDescription(toTurkish(option.description)).setRequired(required));
      return;
    case 'boolean':
      builder.addBooleanOption((opt) =>
        opt.setName(option.name).setDescription(toTurkish(option.description)).setRequired(required),
      );
      return;
    case 'integer':
      builder.addIntegerOption((opt) => {
        opt.setName(option.name).setDescription(toTurkish(option.description)).setRequired(required);
        if (option.minValue !== undefined) opt.setMinValue(option.minValue);
        if (option.maxValue !== undefined) opt.setMaxValue(option.maxValue);
        return opt;
      });
      return;
    case 'string':
    default:
      builder.addStringOption((opt) => {
        opt.setName(option.name).setDescription(toTurkish(option.description)).setRequired(required);
        if (option.choices?.length) {
          opt.addChoices(...option.choices.map((choice) => ({ name: toTurkish(choice.name), value: String(choice.value) })));
        }
        return opt;
      });
  }
}

export function buildCommand(command) {
  const builder = new SlashCommandBuilder().setName(command.name).setDescription(toTurkish(command.description));
  for (const option of command.options ?? []) {
    addOption(builder, option);
  }
  return builder.toJSON();
}
