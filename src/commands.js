import { moderationCommands } from './modules/moderation/commands.js';
import { channelCommands } from './modules/channels/commands.js';
import { ticketCommands } from './modules/tickets/commands.js';
import { logCommands } from './modules/logs/commands.js';
import { voiceCommands } from './modules/voice/commands.js';
import { settingsCommands } from './modules/settings/commands.js';
import { utilityCommands } from './modules/utility/commands.js';

const ALL_COMMANDS = [
  ...moderationCommands,
  ...channelCommands,
  ...ticketCommands,
  ...logCommands,
  ...voiceCommands,
  ...settingsCommands,
  ...utilityCommands,
];

export function getAllCommands() {
  return ALL_COMMANDS;
}

export function registerCommands(client) {
  for (const command of ALL_COMMANDS) {
    if (client.commands.has(command.name)) {
      throw new Error(`Yinelenen komut adi: ${command.name}`);
    }

    client.commands.set(command.name, command);
    client.prefixCommands.set(command.name.toLocaleLowerCase('tr'), command);

    for (const alias of command.aliases ?? []) {
      const key = alias.toLocaleLowerCase('tr');
      if (!client.prefixCommands.has(key)) {
        client.prefixCommands.set(key, command);
      }
    }
  }
}
