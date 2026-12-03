import { REST, Routes } from 'discord.js';
import { env } from '../core/env.js';
import { getAllCommands } from '../commands.js';
import { buildCommand } from '../core/slash.js';

async function main() {
  const body = getAllCommands().map(buildCommand);
  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);

  await rest.put(Routes.applicationGuildCommands(env.CLIENT_ID, env.GUILD_ID), { body });

  console.log(`[deploy] ${body.length} slash komutu ${env.GUILD_ID} sunucusuna kaydedildi.`);
}

void main().catch((error) => {
  console.error('[deploy] komutlar kaydedilemedi:', error);
  process.exit(1);
});
