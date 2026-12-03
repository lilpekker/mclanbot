import { discardAllOpenSessions, closeSession, discardSession, startSession } from '../../db/repos/voice.js';
import { getSettings } from '../../db/repos/settings.js';
import { env } from '../../core/env.js';
import { moduleLogger } from '../../core/logger.js';

const log = moduleLogger('voice-tracking');

function shouldCount(client, state) {
  if (!state.channelId) return false;
  const member = state.member;
  if (!member || member.user.bot) return false;

  const settings = client.settingsFor(state.guild.id);
  const rules = settings.voiceRules;

  if (rules.excludeAfk && state.channelId === state.guild.afkChannelId) return false;
  if (!rules.countSelfMute && state.selfMute) return false;
  if (!rules.countSelfDeaf && state.selfDeaf) return false;

  return true;
}

function finishSession(session, leftAt) {
  closeSession(session.sessionId, leftAt);

  const settings = getSettings(session.guildId);
  const seconds = Math.round((leftAt - session.joinedAt) / 1000);
  if (seconds < settings.voiceRules.minSessionSec) {
    discardSession(session.sessionId);
  }
}

export function handleVoiceState(client, oldState, newState) {
  const guild = newState.guild ?? oldState.guild;
  if (!guild) return;

  const userId = newState.id;
  const key = `${guild.id}:${userId}`;
  const now = Date.now();

  const existing = client.voiceSessions.get(key);
  const counting = shouldCount(client, newState);

  if (existing && (!counting || existing.channelId !== newState.channelId)) {
    finishSession(existing, now);
    client.voiceSessions.delete(key);
  }

  const current = client.voiceSessions.get(key);
  if (!current && counting && newState.channelId) {
    const sessionId = startSession(guild.id, userId, newState.channelId, now);
    client.voiceSessions.set(key, {
      sessionId,
      guildId: guild.id,
      userId,
      channelId: newState.channelId,
      joinedAt: now,
    });
  }
}

export function reconcileVoiceSessions(client) {
  const discarded = discardAllOpenSessions();
  client.voiceSessions.clear();

  const guild = client.guilds.cache.get(env.GUILD_ID);
  if (!guild) return;

  const now = Date.now();
  let opened = 0;

  for (const state of guild.voiceStates.cache.values()) {
    if (!shouldCount(client, state) || !state.channelId) continue;
    const sessionId = startSession(guild.id, state.id, state.channelId, now);
    client.voiceSessions.set(`${guild.id}:${state.id}`, {
      sessionId,
      guildId: guild.id,
      userId: state.id,
      channelId: state.channelId,
      joinedAt: now,
    });
    opened += 1;
  }

  log.info({ discarded, opened }, 'ses oturumlari yeniden kuruldu');
}

export function registerVoiceTracking(client) {
  client.on('voiceStateUpdate', (oldState, newState) => {
    try {
      handleVoiceState(client, oldState, newState);
    } catch (error) {
      log.warn({ err: error }, 'ses oturumu islenemedi');
    }
  });
}
