import { UserError } from './errors.js';
import { parseDuration } from './time.js';

export function parseUserId(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  const mention = /^<@!?(\d{15,25})>$/.exec(trimmed);
  if (mention) return mention[1];
  if (/^\d{15,25}$/.test(trimmed)) return trimmed;
  return null;
}

export function parseRoleId(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  const mention = /^<@&(\d{15,25})>$/.exec(trimmed);
  if (mention) return mention[1];
  if (/^\d{15,25}$/.test(trimmed)) return trimmed;
  return null;
}

export function parseChannelId(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  const mention = /^<#(\d{15,25})>$/.exec(trimmed);
  if (mention) return mention[1];
  if (/^\d{15,25}$/.test(trimmed)) return trimmed;
  return null;
}

export function tokenize(rest) {
  const tokens = [];
  const regex = /"([^"]*)"|\S+/g;
  let match;
  while ((match = regex.exec(rest)) !== null) {
    tokens.push(match[1] ?? match[0]);
  }
  return tokens;
}

async function resolveMember(guild, token) {
  const id = parseUserId(token);
  if (id) {
    return guild.members.fetch(id).catch(() => null);
  }
  const lower = token.toLocaleLowerCase('tr');
  const cached = guild.members.cache.find(
    (member) =>
      member.user.username.toLocaleLowerCase('tr') === lower ||
      member.displayName.toLocaleLowerCase('tr') === lower,
  );
  return cached ?? null;
}

async function resolveChannel(guild, token) {
  const id = parseChannelId(token);
  if (id) {
    return guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
  }
  const lower = token.toLocaleLowerCase('tr');
  return guild.channels.cache.find((channel) => channel.name.toLocaleLowerCase('tr') === lower) ?? null;
}

function resolveRole(guild, token) {
  const id = parseRoleId(token);
  if (id) return guild.roles.cache.get(id) ?? null;
  const lower = token.toLocaleLowerCase('tr');
  return guild.roles.cache.find((role) => role.name.toLocaleLowerCase('tr') === lower) ?? null;
}

export async function resolvePrefixArgs(guild, command, rest) {
  const args = {};
  const specs = command.args ?? [];
  const tokens = tokenize(rest);
  let index = 0;

  for (const spec of specs) {
    if (spec.rest) {
      const remaining = tokens.slice(index).join(' ').trim();
      args[spec.name] = remaining.length ? remaining : undefined;
      index = tokens.length;
    } else {
      const token = tokens[index];
      if (token !== undefined) index += 1;

      if (token === undefined) {
        args[spec.name] = undefined;
      } else {
        switch (spec.type) {
          case 'user':
            args[spec.name] = await resolveMember(guild, token);
            break;
          case 'id':
            args[spec.name] = parseUserId(token) ?? token;
            break;
          case 'channel': {
            const channel = await resolveChannel(guild, token);
            args[spec.name] = channel?.id ?? null;
            break;
          }
          case 'role': {
            const role = resolveRole(guild, token);
            args[spec.name] = role?.id ?? null;
            break;
          }
          case 'integer': {
            const value = Number.parseInt(token, 10);
            args[spec.name] = Number.isFinite(value) ? value : undefined;
            break;
          }
          case 'boolean':
            args[spec.name] = ['evet', 'true', 'acik', 'açık', '1'].includes(token.toLocaleLowerCase('tr'));
            break;
          case 'duration': {
            const ms = parseDuration(token);
            args[spec.name] = ms ?? undefined;
            break;
          }
          case 'string':
          default:
            args[spec.name] = token;
            break;
        }
      }
    }

    if (args[spec.name] === undefined && !spec.optional && !spec.rest) {
      throw new UserError(`Eksik parametre: **${spec.name}**\nKullanim: \`${command.name} ${usageFor(command)}\``);
    }
  }

  return args;
}

export function usageFor(command) {
  return (command.args ?? [])
    .map((spec) => {
      const base = spec.rest ? `[${spec.name}...]` : spec.optional ? `[${spec.name}]` : `<${spec.name}>`;
      return spec.type === 'duration' ? `${base}` : base;
    })
    .join(' ');
}
