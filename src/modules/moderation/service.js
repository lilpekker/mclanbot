import { GuildMember } from 'discord.js';
import { createCase, getActiveTimeout, setCaseActive } from '../../db/repos/cases.js';
import { addWarning, countActiveWarnings } from '../../db/repos/warns.js';
import { markAuditMarker } from '../../db/repos/logConfig.js';
import { getSettings } from '../../db/repos/settings.js';
import { assertHierarchy } from '../../core/guards.js';
import { UserError, describeError } from '../../core/errors.js';
import { BRAND, panel, v2Message } from '../../core/ui/kit.js';
import { formatDuration, MAX_TIMEOUT_MS } from '../../core/time.js';
import { sendLog } from '../logs/router.js';
import { findEscalationStep } from './escalation.js';
import { config } from '../../core/config.js';

function actorLabel(actor) {
  return `${actor.user.tag} (\`${actor.id}\`)`;
}

function reasonText(reason) {
  return reason?.trim() ? reason.trim() : 'Sebep belirtilmedi';
}

async function dmUser(user, title, body) {
  await user
    .send(
      v2Message(
        panel({
          accent: BRAND.danger,
          title,
          body,
          footer: `Itirazin varsa ${config.botName} yonetimine ulas.`,
        }),
      ),
    )
    .catch(() => undefined);
}

export async function banUser(opts) {
  const { guild, actor } = opts;
  const user = opts.target instanceof GuildMember ? opts.target.user : opts.target;
  const member =
    opts.target instanceof GuildMember
      ? opts.target
      : guild.members.cache.get(user.id) ?? (await guild.members.fetch(user.id).catch(() => null));

  if (user.id === guild.ownerId) throw new UserError('Sunucu sahibi banlanamaz.');
  if (member) assertHierarchy(actor, member, guild.members.me);

  const deleteDays = Math.min(7, Math.max(0, opts.deleteDays ?? 0));
  const record = createCase({
    guildId: guild.id,
    type: 'BAN',
    targetId: user.id,
    actorId: actor.id,
    reason: opts.reason ?? null,
  });

  markAuditMarker(`BAN:${user.id}`);
  try {
    await guild.members.ban(user.id, {
      reason: `${actor.user.tag}: ${reasonText(opts.reason)}`,
      deleteMessageSeconds: deleteDays * 86_400,
    });
  } catch (error) {
    setCaseActive(guild.id, record.id, false);
    throw new UserError(`Ban başarısız: ${describeError(error)}`);
  }

  await dmUser(user, 'Sunucudan banlandın', `**Sunucu:** ${guild.name}\n**Sebep:** ${reasonText(opts.reason)}`);

  await sendLog(guild, 'MOD', {
    title: 'Üye banlandı',
    accent: BRAND.danger,
    fields: [
      ['Üye', `${user.tag} (\`${user.id}\`)`],
      ['Yetkili', actorLabel(actor)],
      ['Sebep', reasonText(opts.reason)],
      ['Mesaj silme', deleteDays ? `${deleteDays} gün` : 'yok'],
    ],
  });

  return record;
}

export async function unbanUser(opts) {
  const { guild, actor, userId } = opts;
  if (!/^\d{15,25}$/.test(userId)) throw new UserError('Geçerli bir kullanıcı ID gir.');

  const banInfo = await guild.bans.fetch(userId).catch(() => null);
  if (!banInfo) throw new UserError('Bu kullanıcı bu sunucuda banlı değil.');

  const record = createCase({
    guildId: guild.id,
    type: 'UNBAN',
    targetId: userId,
    actorId: actor.id,
    reason: opts.reason ?? null,
  });

  markAuditMarker(`UNBAN:${userId}`);
  await guild.bans.remove(userId, `${actor.user.tag}: ${reasonText(opts.reason)}`);

  await dmUser(banInfo.user, 'Ban kaldırıldı', `**Sunucu:** ${guild.name}\n**Sebep:** ${reasonText(opts.reason)}`);

  await sendLog(guild, 'MOD', {
    title: 'Ban kaldırıldı',
    accent: BRAND.success,
    fields: [
      ['Üye', `${banInfo.user.tag} (\`${userId}\`)`],
      ['Yetkili', actorLabel(actor)],
      ['Sebep', reasonText(opts.reason)],
    ],
  });

  return record;
}

export async function kickMember(opts) {
  const { guild, actor, member } = opts;
  assertHierarchy(actor, member, guild.members.me);

  const record = createCase({
    guildId: guild.id,
    type: 'KICK',
    targetId: member.id,
    actorId: actor.id,
    reason: opts.reason ?? null,
  });

  markAuditMarker(`KICK:${member.id}`);
  try {
    await member.kick(`${actor.user.tag}: ${reasonText(opts.reason)}`);
  } catch (error) {
    setCaseActive(guild.id, record.id, false);
    throw new UserError(`Atma islemi basarisiz: ${describeError(error)}`);
  }

  await dmUser(member.user, 'Sunucudan atildin', `**Sunucu:** ${guild.name}\n**Sebep:** ${reasonText(opts.reason)}`);

  await sendLog(guild, 'MOD', {
    title: 'Üye atıldı',
    accent: BRAND.danger,
    fields: [
      ['Üye', `${member.user.tag} (\`${member.id}\`)`],
      ['Yetkili', actorLabel(actor)],
      ['Sebep', reasonText(opts.reason)],
    ],
  });

  return record;
}

export async function timeoutMember(opts) {
  const { guild, actor, member } = opts;

  if (opts.durationMs > MAX_TIMEOUT_MS) {
    throw new UserError('Zaman aşımı en fazla 28 gün olabilir.');
  }
  if (opts.durationMs < 5_000) {
    throw new UserError('En az 5 saniyelik bir zaman aşımı gir.');
  }

  assertHierarchy(actor, member, guild.members.me);

  const record = createCase({
    guildId: guild.id,
    type: 'TIMEOUT',
    targetId: member.id,
    actorId: actor.id,
    reason: opts.reason ?? null,
    durationMs: opts.durationMs,
    expiresAt: Date.now() + opts.durationMs,
  });

  markAuditMarker(`MEMBER_UPDATE:${member.id}`);
  try {
    await member.timeout(opts.durationMs, `${actor.user.tag}: ${reasonText(opts.reason)}`);
  } catch (error) {
    setCaseActive(guild.id, record.id, false);
    throw new UserError(`Zaman aşımı uygulanamadı: ${describeError(error)}`);
  }

  await dmUser(
    member.user,
    'Zaman aşımına uğradın',
    `**Sunucu:** ${guild.name}\n**Süre:** ${formatDuration(opts.durationMs)}\n**Sebep:** ${reasonText(opts.reason)}`,
  );

  await sendLog(guild, 'MOD', {
    title: opts.automatic ? 'Otomatik zaman aşımı' : 'Üye zaman aşımına uğratıldı',
    accent: BRAND.warning,
    fields: [
      ['Üye', `${member.user.tag} (\`${member.id}\`)`],
      ['Yetkili', actorLabel(actor)],
      ['Süre', formatDuration(opts.durationMs)],
      ['Sebep', reasonText(opts.reason)],
    ],
  });

  return record;
}

export async function removeTimeout(opts) {
  const { guild, actor, member } = opts;

  if (!member.isCommunicationDisabled()) {
    throw new UserError('Bu üyenin aktif bir zaman aşımı kaydı yok.');
  }

  const active = getActiveTimeout(guild.id, member.id);

  const record = createCase({
    guildId: guild.id,
    type: 'UNMUTE',
    targetId: member.id,
    actorId: actor.id,
    reason: opts.reason ?? null,
  });

  markAuditMarker(`MEMBER_UPDATE:${member.id}`);
  try {
    await member.timeout(null, `${actor.user.tag}: ${reasonText(opts.reason)}`);
  } catch (error) {
    setCaseActive(guild.id, record.id, false);
    throw new UserError(`Zaman aşımı kaldırılamadı: ${describeError(error)}`);
  }

  if (active) setCaseActive(guild.id, active.id, false);

  await sendLog(guild, 'MOD', {
    title: 'Zaman aşımı kaldırıldı',
    accent: BRAND.success,
    fields: [
      ['Üye', `${member.user.tag} (\`${member.id}\`)`],
      ['Yetkili', actorLabel(actor)],
      ['Sebep', reasonText(opts.reason)],
    ],
  });

  return record;
}

export async function warnMember(opts) {
  const { guild, actor, member } = opts;
  assertHierarchy(actor, member, guild.members.me);

  const record = createCase({
    guildId: guild.id,
    type: 'WARN',
    targetId: member.id,
    actorId: actor.id,
    reason: opts.reason ?? null,
  });

  addWarning({
    caseId: record.id,
    guildId: guild.id,
    userId: member.id,
    actorId: actor.id,
    reason: opts.reason ?? null,
  });

  const warnCount = countActiveWarnings(guild.id, member.id);

  await dmUser(
    member.user,
    'Uyari aldin',
    `**Sunucu:** ${guild.name}\n**Sebep:** ${reasonText(opts.reason)}\n**Aktif uyari:** ${warnCount}`,
  );

  await sendLog(guild, 'MOD', {
    title: 'Üye uyarıldı',
    accent: BRAND.warning,
    fields: [
      ['Üye', `${member.user.tag} (\`${member.id}\`)`],
      ['Yetkili', actorLabel(actor)],
      ['Sebep', reasonText(opts.reason)],
      ['Aktif uyari', `${warnCount}`],
    ],
  });

  const step = findEscalationStep(getSettings(guild.id), warnCount);
  let escalation = null;

  if (step) {
    escalation = await timeoutMember({
      guild,
      actor,
      member,
      durationMs: step.durationMs,
      reason: `${warnCount} uyari esigine ulasildi`,
      automatic: true,
    });
  }

  return { record, warnCount, escalation };
}
