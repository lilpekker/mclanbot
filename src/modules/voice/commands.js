import { GuildMember, PermissionFlagsBits, ButtonStyle } from 'discord.js';
import { BRAND, button, panel, row } from '../../core/ui/kit.js';
import { UserError } from '../../core/errors.js';
import { formatDurationShort } from '../../core/time.js';
import { createCase } from '../../db/repos/cases.js';
import { markAuditMarker } from '../../db/repos/logConfig.js';
import { sendLog } from '../logs/router.js';
import { getUserChannelTotals, leaderboard, userSeconds } from './aggregation.js';
import { config } from '../../core/config.js';

export const PERIOD_LABELS = {
  gun: 'Son 24 saat',
  hafta: 'Son 7 gun',
  ay: 'Son 30 gun',
  tum: 'Tum zamanlar',
};

export function normalizePeriod(raw) {
  const value = raw.trim().toLocaleLowerCase('tr');
  const map = { gun: 'gun', gün: 'gun', hafta: 'hafta', ay: 'ay', tum: 'tum', tüm: 'tum' };
  return map[value] ?? 'hafta';
}

export function periodSince(period) {
  const now = Date.now();
  switch (period) {
    case 'gun':
      return now - 86_400_000;
    case 'hafta':
      return now - 7 * 86_400_000;
    case 'ay':
      return now - 30 * 86_400_000;
    default:
      return null;
  }
}

const MEDALS = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];

export function buildLeaderboardPanel(client, guildId, period, limit, selfId) {
  const since = periodSince(period);
  const guild = client.guilds.cache.get(guildId);
  const cachedMembers = guild?.members.cache;
  const entries = leaderboard(client, guildId, since).filter(
    (entry) => !cachedMembers || cachedMembers.size === 0 || cachedMembers.has(entry.userId),
  );
  const top = entries.slice(0, limit);

  const body = top.length
    ? top
        .map((entry, index) => {
          const prefix = index < 3 ? `${MEDALS[index]} ` : `**#${index + 1}** `;
          return `${prefix}<@${entry.userId}> — **${formatDurationShort(entry.seconds * 1000)}**`;
        })
        .join('\n')
    : '*Henuz ses verisi yok.*';

  const rows = [
    row(
      button(`sestop:refresh:${period}:${limit}`, 'Yenile', ButtonStyle.Secondary),
    ),
  ];

  const fields = [['Aralik', PERIOD_LABELS[period] ?? 'Tum zamanlar']];

  if (selfId) {
    const selfIndex = entries.findIndex((entry) => entry.userId === selfId);
    const self = selfIndex >= 0 ? entries[selfIndex] : null;
    fields.push([
      'Sen',
      self ? `#${selfIndex + 1} — ${formatDurationShort(self.seconds * 1000)}` : 'listede yok',
    ]);
  }

  const total = entries.reduce((sum, entry) => sum + entry.seconds, 0);
  fields.push(['Toplam kayit', `${entries.length} uye • ${formatDurationShort(total * 1000)}`]);

  return panel({
    accent: BRAND.primary,
    title: 'Ses aktivitesi siralamsi',
    body,
    fields,
    rows,
    footer: `${config.botName} • Ses oturumlari sadece aktif (mikrofon/kulaklik acik) sureleri sayar.`,
  });
}

function requireMember(ctx) {
  const value = ctx.args.uye;
  if (value instanceof GuildMember) return value;
  throw new UserError('Gecerli bir uye sec.');
}

const sestop = {
  name: 'sestop',
  aliases: ['sesleaderboard', 'sessiralama'],
  description: 'Ses aktivitesi siralmasini gosterir',
  category: 'ses',
  options: [
    {
      name: 'periyot',
      description: 'Zaman araligi',
      type: 'string',
      choices: [
        { name: 'Son 24 saat', value: 'gun' },
        { name: 'Son 7 gun', value: 'hafta' },
        { name: 'Son 30 gun', value: 'ay' },
        { name: 'Tum zamanlar', value: 'tum' },
      ],
    },
    { name: 'limit', description: 'Kac kisi listelensin (5-25)', type: 'integer', minValue: 5, maxValue: 25 },
  ],
  args: [
    { name: 'periyot', type: 'string', optional: true },
    { name: 'limit', type: 'integer', optional: true },
  ],
  defer: 'public',
  async execute(ctx) {
    const period = normalizePeriod(String(ctx.args.periyot ?? 'hafta'));
    const limit = Math.min(25, Math.max(5, Number(ctx.args.limit ?? 10)));

    await ctx.reply({
      components: [buildLeaderboardPanel(ctx.client, ctx.guild.id, period, limit, ctx.member.id)],
    });
  },
};

const sure = {
  name: 'sure',
  aliases: ['süre', 'session', 'sesstat'],
  description: 'Bir uyenin ses istatistiklerini gosterir',
  category: 'ses',
  options: [{ name: 'uye', description: 'Istatistikleri goruntulenecek uye', type: 'user' }],
  args: [{ name: 'uye', type: 'user', optional: true }],
  async execute(ctx) {
    const target = ctx.args.uye instanceof GuildMember ? ctx.args.uye : ctx.member;
    const since = { gun: 86_400_000, hafta: 7 * 86_400_000, ay: 30 * 86_400_000 };

    const daySeconds = userSeconds(ctx.client, ctx.guild.id, target.id, Date.now() - since.gun);
    const weekSeconds = userSeconds(ctx.client, ctx.guild.id, target.id, Date.now() - since.hafta);
    const monthSeconds = userSeconds(ctx.client, ctx.guild.id, target.id, Date.now() - since.ay);
    const allSeconds = userSeconds(ctx.client, ctx.guild.id, target.id, null);

    const channels = getUserChannelTotals(ctx.guild.id, target.id, null)
      .map((row) => `<#${row.channelId}> — ${formatDurationShort(row.seconds * 1000)}`)
      .join('\n');

    const ranked = leaderboard(ctx.client, ctx.guild.id, null);
    const rank = ranked.findIndex((entry) => entry.userId === target.id) + 1;

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: `${target.user.username} • ses istatistikleri`,
          thumb: target.displayAvatarURL({ size: 128 }),
          fields: [
            ['Gunluk', formatDurationShort(daySeconds * 1000)],
            ['Haftalik', formatDurationShort(weekSeconds * 1000)],
            ['Aylik', formatDurationShort(monthSeconds * 1000)],
            ['Toplam', formatDurationShort(allSeconds * 1000)],
            ['Siralama', rank > 0 ? `#${rank}` : 'listede yok'],
            ['En cok vakit', channels || 'kayit yok'],
          ],
        }),
      ],
    });
  },
};

const voiceDisconnect = {
  name: 'sescikar',
  aliases: ['sesat', 'vcdc'],
  description: 'Uyeyi bulundugu ses kanalindan cikarir',
  category: 'ses',
  options: [
    { name: 'uye', description: 'Ses kanalindan cikarilacak uye', type: 'user', required: true },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.MoveMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    if (!member.voice.channel) throw new UserError('Bu uye bir ses kanalinda degil.');

    const channelId = member.voice.channel.id;
    markAuditMarker(`VOICE_DISCONNECT:${member.id}`);
    await member.voice.disconnect(`${ctx.member.user.tag}: ${ctx.args.sebep ?? 'ses kanalindan cikarildi'}`);

    const record = createCase({
      guildId: ctx.guild.id,
      type: 'VOICE_DISCONNECT',
      targetId: member.id,
      actorId: ctx.member.id,
      reason: ctx.args.sebep ?? null,
      channelId,
    });

    await sendLog(ctx.guild, 'MOD', {
      title: 'Uye ses kanalindan cikarildi',
      accent: BRAND.warning,
      fields: [
        ['Uye', `${member.user.tag} (\`${member.id}\`)`],
        ['Kanal', `<#${channelId}>`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
        ['Sebep', ctx.args.sebep ?? 'belirtilmedi'],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Uye ses kanalindan cikarildi',
          fields: [['Uye', `<@${member.id}>`], ['Kanal', `<#${channelId}>`]],
        }),
      ],
      ephemeral: true,
    });

    return record;
  },
};

function voiceMuteCommand(mute) {
  return {
    name: mute ? 'sesmute' : 'sesunmute',
    aliases: mute ? ['sesmute'] : ['sesunmute'],
    description: mute ? 'Uyeyi sunucu tarafinda susturur' : 'Uyenin sunucu susturmasini kaldirir',
    category: 'ses',
    options: [
      { name: 'uye', description: 'Hedef uye', type: 'user', required: true },
      { name: 'sebep', description: 'Sebep', type: 'string' },
    ],
    args: [
      { name: 'uye', type: 'user' },
      { name: 'sebep', type: 'string', rest: true, optional: true },
    ],
    requiredPerms: [PermissionFlagsBits.MuteMembers],
    async execute(ctx) {
      const member = requireMember(ctx);
      if (!member.voice.channel) throw new UserError('Bu uye bir ses kanalinda degil.');

      markAuditMarker(`VOICE_MUTE:${member.id}`);
      await member.voice.setMute(mute, `${ctx.member.user.tag}: ${ctx.args.sebep ?? 'ses moderasyonu'}`);

      const record = createCase({
        guildId: ctx.guild.id,
        type: mute ? 'VOICE_MUTE' : 'VOICE_UNMUTE',
        targetId: member.id,
        actorId: ctx.member.id,
        reason: ctx.args.sebep ?? null,
        channelId: member.voice.channel.id,
      });

      await sendLog(ctx.guild, 'VOICE', {
        title: mute ? 'Uye sunucu tarafinda susturuldu' : 'Sunucu susturmasi kaldirildi',
        accent: mute ? BRAND.warning : BRAND.success,
        fields: [
          ['Uye', `${member.user.tag} (\`${member.id}\`)`],
          ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
        ],
      });

      await ctx.reply({
        components: [
          panel({
            accent: BRAND.success,
            title: mute ? 'Uye susturuldu' : 'Susturma kaldirildi',
            fields: [['Uye', `<@${member.id}>`]],
          }),
        ],
        ephemeral: true,
      });

      return record;
    },
  };
}

export const voiceCommands = [sestop, sure, voiceDisconnect, voiceMuteCommand(true), voiceMuteCommand(false)];
