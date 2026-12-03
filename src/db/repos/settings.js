import { db } from '../index.js';

export const DEFAULT_WELCOME_TEMPLATE =
  'Hos geldin {mention}! **{server}** sunucusuna katildin. Seninle birlikte **{memberCount}** kisiyiz.';
export const DEFAULT_GOODBYE_TEMPLATE = '**{user}** sunucudan ayrildi. Kalan uye: **{memberCount}**.';

export const DEFAULT_VOICE_RULES = {
  excludeAfk: true,
  minSessionSec: 60,
  countSelfMute: false,
  countSelfDeaf: false,
};

export const DEFAULT_WARN_ESCALATION = [
  { warns: 3, durationMs: 3_600_000 },
  { warns: 5, durationMs: 86_400_000 },
];

const COLUMN_MAP = {
  prefix: 'prefix',
  adminRoleId: 'admin_role_id',
  staffRoleIds: 'staff_role_ids',
  logCategoryId: 'log_category_id',
  welcomeChannelId: 'welcome_channel_id',
  goodbyeChannelId: 'goodbye_channel_id',
  welcomeTemplate: 'welcome_template',
  goodbyeTemplate: 'goodbye_template',
  autoRoleId: 'auto_role_id',
  ticketCategoryId: 'ticket_category_id',
  ticketPanelChannelId: 'ticket_panel_channel_id',
  ticketPanelMessageId: 'ticket_panel_message_id',
  voiceRules: 'voice_rules',
  warnEscalation: 'warn_escalation',
  attachmentRetentionDays: 'attachment_retention_days',
};

function parseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function rowToSettings(row) {
  return {
    guildId: row.guild_id,
    prefix: row.prefix,
    adminRoleId: row.admin_role_id,
    staffRoleIds: parseJson(row.staff_role_ids, []),
    logCategoryId: row.log_category_id,
    welcomeChannelId: row.welcome_channel_id,
    goodbyeChannelId: row.goodbye_channel_id,
    welcomeTemplate: row.welcome_template,
    goodbyeTemplate: row.goodbye_template,
    autoRoleId: row.auto_role_id,
    ticketCategoryId: row.ticket_category_id,
    ticketPanelChannelId: row.ticket_panel_channel_id,
    ticketPanelMessageId: row.ticket_panel_message_id,
    voiceRules: { ...DEFAULT_VOICE_RULES, ...parseJson(row.voice_rules, {}) },
    warnEscalation: parseJson(row.warn_escalation, DEFAULT_WARN_ESCALATION),
    attachmentRetentionDays: row.attachment_retention_days,
  };
}

export function getSettings(guildId) {
  const existing = db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
  if (existing) return rowToSettings(existing);

  const now = Date.now();
  db.prepare(
    `INSERT INTO guild_settings (guild_id, staff_role_ids, voice_rules, warn_escalation, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    guildId,
    '[]',
    JSON.stringify(DEFAULT_VOICE_RULES),
    JSON.stringify(DEFAULT_WARN_ESCALATION),
    now,
    now,
  );

  return rowToSettings(db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId));
}

export function updateSettings(guildId, patch) {
  getSettings(guildId);

  const sets = [];
  const values = [];

  for (const [key, value] of Object.entries(patch)) {
    const column = COLUMN_MAP[key];
    if (!column) continue;

    let serialized = value;
    if (key === 'staffRoleIds' || key === 'voiceRules' || key === 'warnEscalation') {
      serialized = JSON.stringify(value ?? (key === 'staffRoleIds' ? [] : null));
    }

    sets.push(`${column} = ?`);
    values.push(serialized ?? null);
  }

  if (sets.length > 0) {
    sets.push('updated_at = ?');
    values.push(Date.now(), guildId);
    db.prepare(`UPDATE guild_settings SET ${sets.join(', ')} WHERE guild_id = ?`).run(...values);
  }

  return getSettings(guildId);
}

export function setEscalationStep(guildId, warns, durationMs) {
  const settings = getSettings(guildId);
  const steps = settings.warnEscalation.filter((step) => step.warns !== warns);
  steps.push({ warns, durationMs });
  steps.sort((a, b) => a.warns - b.warns);
  return updateSettings(guildId, { warnEscalation: steps });
}
