import { MessageFlags } from 'discord.js';
import { Context } from './context.js';
import { assertAccess, checkCooldown } from './guards.js';
import { UserError, describeError } from './errors.js';
import { logger } from './logger.js';
import { errorPanel } from './ui/kit.js';
import { env, ownerIds } from './env.js';
import { config } from './config.js';
import { resolvePrefixArgs } from './parse.js';

function readSlashArgs(interaction, command) {
  const args = {};
  for (const option of command.options ?? []) {
    switch (option.type) {
      case 'user':
        args[option.name] = interaction.options.getMember(option.name) ?? interaction.options.getUser(option.name) ?? null;
        break;
      case 'channel':
        args[option.name] = interaction.options.getChannel(option.name) ?? null;
        break;
      case 'role':
        args[option.name] = interaction.options.getRole(option.name) ?? null;
        break;
      case 'integer':
        args[option.name] = interaction.options.getInteger(option.name) ?? null;
        break;
      case 'boolean':
        args[option.name] = interaction.options.getBoolean(option.name) ?? null;
        break;
      default:
        args[option.name] = interaction.options.getString(option.name) ?? null;
        break;
    }
  }
  return args;
}

async function notifyOwner(client, command, error) {
  const ownerId = ownerIds[0];
  if (!ownerId) return;
  const user = await client.users.fetch(ownerId).catch(() => null);
  if (!user) return;
  await user
    .send(`**/${command}** komutunda hata:\n\`\`\`\n${describeError(error)}\n\`\`\``)
    .catch(() => undefined);
}

async function runCommand(ctx, command) {
  try {
    await command.execute(ctx);
  } catch (error) {
    if (error instanceof UserError) {
      await ctx
        .reply({ components: [errorPanel(error.message)], ephemeral: true })
        .catch(() => undefined);
      return;
    }

    logger.error({ err: error, command: command.name, user: ctx.member.id }, 'komut hatasi');
    await ctx
      .reply({
        components: [errorPanel('Beklenmeyen bir hata olustu. Durum loglara yazildi.')],
        ephemeral: true,
      })
      .catch(() => undefined);
    void notifyOwner(ctx.client, command.name, error);
  }
}

export async function handleSlashCommand(client, interaction) {
  if (!interaction.inCachedGuild()) {
    await interaction
      .reply({ content: 'Bu bot sadece sunucu icinde calisir.', flags: MessageFlags.Ephemeral })
      .catch(() => undefined);
    return;
  }

  if (interaction.guildId !== env.GUILD_ID) return;

  const command = client.commands.get(interaction.commandName);
  if (!command) return;

  const settings = client.settingsFor(interaction.guildId);
  const channel =
    interaction.channel && interaction.channel.isTextBased() && !interaction.channel.isDMBased()
      ? interaction.channel
      : null;

  const ctx = new Context(
    client,
    interaction.guild,
    channel,
    interaction.member,
    readSlashArgs(interaction, command),
    settings,
    logger.child({ command: command.name, source: 'slash' }),
    'slash',
    interaction,
  );

  try {
    assertAccess(interaction.member, command, settings);
    checkCooldown(client, interaction.member.id, command);
  } catch (error) {
    if (error instanceof UserError) {
      await interaction
        .reply({ components: [errorPanel(error.message)], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral })
        .catch(() => undefined);
      return;
    }
    throw error;
  }

  if (command.defer) {
    await interaction
      .deferReply({ flags: command.defer === 'ephemeral' ? MessageFlags.Ephemeral : undefined })
      .catch(() => undefined);
  }

  let autoDefer;
  if (!command.defer) {
    autoDefer = setTimeout(() => {
      if (!interaction.deferred && !interaction.replied) {
        void interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);
      }
    }, 2200);
    autoDefer.unref?.();
  }

  try {
    await runCommand(ctx, command);
  } finally {
    if (autoDefer) clearTimeout(autoDefer);
  }
}

export async function handlePrefixCommand(client, message) {
  if (!message.inGuild() || message.author.bot) return;
  if (message.guildId !== env.GUILD_ID) return;
  if (!message.content) return;

  const settings = client.settingsFor(message.guildId);
  const contentLower = message.content.toLocaleLowerCase('tr');

  const prefixes = [...new Set([settings.prefix, ...config.prefixes])]
    .filter((value) => value.length > 0)
    .sort((a, b) => b.length - a.length);

  const prefix = prefixes.find((value) => contentLower.startsWith(value.toLocaleLowerCase('tr')));
  if (!prefix) return;

  const body = message.content.slice(prefix.length).trim();
  if (!body) return;

  const match = /^(\S+)\s*([\s\S]*)$/.exec(body);
  if (!match) return;

  const name = match[1].toLocaleLowerCase('tr');
  const rest = match[2] ?? '';

  let command = client.prefixCommands.get(name);
  let commandRest = rest;

  if (name === 'kilit' && /^(ac|aç)(\s|$)/.test(commandRest.toLocaleLowerCase('tr'))) {
    command = client.prefixCommands.get('kilit-ac');
    commandRest = commandRest.replace(/^\S+\s*/, '');
  }

  if (!command) return;

  const member =
    message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member) return;

  let args;
  try {
    args = await resolvePrefixArgs(message.guild, command, commandRest);
  } catch (error) {
    if (error instanceof UserError) {
      await message
        .reply({ components: [errorPanel(error.message)], flags: MessageFlags.IsComponentsV2 })
        .catch(() => undefined);
      return;
    }
    throw error;
  }

  const channel =
    message.channel.isTextBased() && !message.channel.isDMBased() ? message.channel : null;

  const ctx = new Context(
    client,
    message.guild,
    channel,
    member,
    args,
    settings,
    logger.child({ command: command.name, source: 'prefix' }),
    'prefix',
    undefined,
    message,
  );

  try {
    assertAccess(member, command, settings);
    checkCooldown(client, member.id, command);
  } catch (error) {
    if (error instanceof UserError) {
      await message
        .reply({ components: [errorPanel(error.message)], flags: MessageFlags.IsComponentsV2 })
        .catch(() => undefined);
      return;
    }
    throw error;
  }

  await runCommand(ctx, command);
}
