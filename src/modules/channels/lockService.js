import { ChannelType } from 'discord.js';
import { deleteLock, getLock, saveLock } from '../../db/repos/channelState.js';
import { UserError } from '../../core/errors.js';

function isVoiceLike(channel) {
  return channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice;
}

export async function lockChannel(guild, channel, actorId, reason) {
  if (getLock(channel.id)) {
    return { channel, alreadyLocked: true };
  }

  const snapshot = [...channel.permissionOverwrites.cache.values()].map((overwrite) => ({
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow.bitfield.toString(),
    deny: overwrite.deny.bitfield.toString(),
  }));

  saveLock(channel.id, guild.id, JSON.stringify(snapshot), actorId);

  try {
    await channel.permissionOverwrites.edit(
      guild.roles.everyone,
      isVoiceLike(channel) ? { Connect: false, Speak: false } : { SendMessages: false, AddReactions: false },
      { reason: reason ?? 'Kanal kilitlendi' },
    );
  } catch (error) {
    deleteLock(channel.id);
    throw new UserError(`Kanal kilitlenemedi: ${error.message}`);
  }

  return { channel, alreadyLocked: false };
}

export async function unlockChannel(guild, channel, reason) {
  const lock = getLock(channel.id);
  if (!lock) return false;

  let snapshot = [];
  try {
    snapshot = JSON.parse(lock.prevOverwrites);
  } catch {
    snapshot = [];
  }

  const overwrites = snapshot.map((entry) => ({
    id: entry.id,
    type: entry.type,
    allow: BigInt(entry.allow),
    deny: BigInt(entry.deny),
  }));

  try {
    await channel.permissionOverwrites.set(overwrites, reason ?? 'Kanal kilidi acildi');
  } catch (error) {
    throw new UserError(`Kanal kilidi acilamadi: ${error.message}`);
  }

  deleteLock(channel.id);
  return true;
}
