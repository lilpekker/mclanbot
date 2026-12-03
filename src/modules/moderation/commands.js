import { GuildMember, PermissionFlagsBits, ButtonStyle } from 'discord.js';
import { BRAND, button, panel, row } from '../../core/ui/kit.js';
import { toTurkish } from '../../core/i18n.js';
import { UserError } from '../../core/errors.js';
import { formatDuration, parseDuration, timestamp } from '../../core/time.js';
import { countCases, createCase, getCase, listCases } from '../../db/repos/cases.js';
import { deactivateWarningByCase } from '../../db/repos/warns.js';
import { markAuditMarker } from '../../db/repos/logConfig.js';
import { sendLog } from '../logs/router.js';
import { renderDeletedMessages } from '../logs/content.js';
import { banUser, kickMember, removeTimeout, timeoutMember, unbanUser, warnMember } from './service.js';

const HISTORY_PAGE_SIZE = 5;
const TYPE_LABELS = {
  BAN: 'Ban',
  UNBAN: 'Ban kaldırma',
  KICK: 'Atma',
  TIMEOUT: 'Zaman aşımı',
  UNMUTE: 'Zaman aşımı kaldırma',
  WARN: 'Uyarı',
  WARNCLEAR: 'Uyarı kaldırma',
  PURGE: 'Mesaj temizleme',
  SLOWMODE: 'Yavaş mod',
  LOCK: 'Kilit',
  UNLOCK: 'Kilit açma',
};

function requireMember(ctx, name = 'uye') {
  const value = ctx.args[name];
  if (value instanceof GuildMember) return value;
  throw new UserError('Gecerli bir uye sec.');
}

function casePanel(title, record, extra) {
  const fields = [
    ['Hedef', record.targetId ? `<@${record.targetId}>` : '-'],
    ['Sebep', record.reason ?? 'Sebep belirtilmedi'],
  ];
  if (record.durationMs) fields.push(['Süre', formatDuration(record.durationMs)]);

  return panel({ accent: BRAND.success, title, fields, footer: extra });
}

export function buildHistoryPanel(guildId, userId, page) {
  const total = countCases(guildId, userId);
  const pages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
  const current = Math.min(Math.max(0, page), pages - 1);
  const records = listCases(guildId, userId, HISTORY_PAGE_SIZE, current * HISTORY_PAGE_SIZE);

  const body = records.length
    ? records
        .map(
          (record) =>
            `**#${record.id}** \`${TYPE_LABELS[record.type] ?? record.type}\` ${record.active ? '' : '*(pasif)*'} • ${timestamp(record.createdAt, 'd')}\n-# ${record.reason ?? 'Sebep belirtilmedi'}`,
        )
        .join('\n')
    : '*Bu uye icin kayit yok.*';

  const rows =
    pages > 1
      ? [
          row(
            button(`history:${userId}:${current - 1}`, 'Onceki', ButtonStyle.Secondary).setDisabled(current === 0),
            button(`history:${userId}:${current + 1}`, 'Sonraki', ButtonStyle.Secondary).setDisabled(
              current >= pages - 1,
            ),
          ),
        ]
      : [];

  return panel({
    accent: BRAND.primary,
    title: 'Ceza gecmisi',
    body,
    fields: [
      ['Uye', `<@${userId}>`],
      ['Toplam kayit', `${total}`],
      ['Sayfa', `${current + 1}/${pages}`],
    ],
    rows,
  });
}

const ban = {
  name: 'ban',
  aliases: ['yasakla'],
  description: 'Üyeyi sunucudan banlar',
  category: 'moderasyon',
  options: [
    { name: 'uye', description: 'Banlanacak üye veya kullanıcı', type: 'user', required: true },
    { name: 'sebep', description: 'Ban sebebi', type: 'string' },
    {
      name: 'mesaj_sil_gun',
      description: 'Son kaç günün mesajı silinsin (0-7)',
      type: 'integer',
      minValue: 0,
      maxValue: 7,
    },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.BanMembers],
  async execute(ctx) {
    const target = ctx.args.uye;
    if (!target) throw new UserError('Geçerli bir üye veya kullanıcı belirt.');

    const record = await banUser({
      guild: ctx.guild,
      actor: ctx.member,
      target,
      reason: ctx.args.sebep ?? null,
      deleteDays: ctx.args.mesaj_sil_gun ?? 0,
    });

    await ctx.reply({ components: [casePanel('Üye banlandı', record)], ephemeral: true });
  },
};

const unban = {
  name: 'unban',
  aliases: ['unyasakla'],
  description: 'Banlı bir kullanıcının banını kaldırır',
  category: 'moderasyon',
  options: [
    { name: 'kullanici_id', description: 'Yasagi kaldirilacak kullanici ID', type: 'string', required: true },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'kullanici_id', type: 'id' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.BanMembers],
  async execute(ctx) {
    const userId = String(ctx.args.kullanici_id ?? '');
    const record = await unbanUser({
      guild: ctx.guild,
      actor: ctx.member,
      userId,
      reason: ctx.args.sebep ?? null,
    });
    await ctx.reply({ components: [casePanel('Ban kaldırıldı', record)], ephemeral: true });
  },
};

const kick = {
  name: 'kick',
  aliases: ['at'],
  description: 'Uyeyi sunucudan atar',
  category: 'moderasyon',
  options: [
    { name: 'uye', description: 'Atilacak uye', type: 'user', required: true },
    { name: 'sebep', description: 'Atma sebebi', type: 'string' },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.KickMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    const record = await kickMember({
      guild: ctx.guild,
      actor: ctx.member,
      member,
      reason: ctx.args.sebep ?? null,
    });
    await ctx.reply({ components: [casePanel('Uye atildi', record)], ephemeral: true });
  },
};

const mute = {
  name: 'mute',
  aliases: ['sustur'],
  description: 'Üyeye süreli zaman aşımı uygular (en az 5 sn, en fazla 28 gün)',
  category: 'moderasyon',
  options: [
    { name: 'uye', description: 'Zaman aşımı uygulanacak üye', type: 'user', required: true },
    { name: 'sure', description: 'Örnek: 10m, 2h, 3g', type: 'string', required: true },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'sure', type: 'duration' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ModerateMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    const durationMs = typeof ctx.args.sure === 'number' ? ctx.args.sure : parseDuration(String(ctx.args.sure ?? ''));

    if (!durationMs) throw new UserError('Geçerli bir süre gir. Örnek: `10m`, `2h`, `3g`.');

    const record = await timeoutMember({
      guild: ctx.guild,
      actor: ctx.member,
      member,
      durationMs,
      reason: ctx.args.sebep ?? null,
    });

    await ctx.reply({ components: [casePanel('Zaman aşımı uygulandı', record)], ephemeral: true });
  },
};

const unmute = {
  name: 'unmute',
  aliases: ['susturmakaldir'],
  description: 'Üyenin zaman aşımını kaldırır',
  category: 'moderasyon',
  options: [
    { name: 'uye', description: 'Zaman aşımı kaldırılacak üye', type: 'user', required: true },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ModerateMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    const record = await removeTimeout({
      guild: ctx.guild,
      actor: ctx.member,
      member,
      reason: ctx.args.sebep ?? null,
    });
    await ctx.reply({ components: [casePanel('Zaman aşımı kaldırıldı', record)], ephemeral: true });
  },
};

const warn = {
  name: 'warn',
  aliases: ['uyar'],
  description: 'Üyeye uyarı verir (eşikte otomatik zaman aşımı uygulanır)',
  category: 'moderasyon',
  options: [
    { name: 'uye', description: 'Uyarılacak üye', type: 'user', required: true },
    { name: 'sebep', description: 'Uyarı sebebi', type: 'string', required: true },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'sebep', type: 'string', rest: true },
  ],
  requiredPerms: [PermissionFlagsBits.ModerateMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    const result = await warnMember({
      guild: ctx.guild,
      actor: ctx.member,
      member,
      reason: ctx.args.sebep ?? null,
    });

    await ctx.reply({
      components: [
        casePanel('Uye uyarildi', result.record, `Toplam aktif uyari: ${result.warnCount}`),
        ...(result.escalation ? [casePanel('Esik asildi: otomatik sure', result.escalation)] : []),
      ],
      ephemeral: true,
    });
  },
};

const history = {
  name: 'gecmis',
  aliases: ['geçmiş', 'history', 'cezagecmisi'],
  description: 'Uyenin ceza gecmisini gosterir',
  category: 'moderasyon',
  options: [{ name: 'uye', description: 'Gecmisi goruntulenecek uye', type: 'user', required: true }],
  args: [{ name: 'uye', type: 'user' }],
  requiredPerms: [PermissionFlagsBits.ModerateMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    await ctx.reply({ components: [buildHistoryPanel(ctx.guild.id, member.id, 0)], ephemeral: true });
  },
};

const warnRemove = {
  name: 'uyarisil',
  description: 'Bir uyarıyı kayıt numarası ile kaldırır',
  category: 'moderasyon',
  options: [
    { name: 'uye', description: 'Üye', type: 'user', required: true },
    { name: 'kayit_no', description: 'Geçmişte görünen kayıt numarası', type: 'integer', required: true, minValue: 1 },
  ],
  args: [
    { name: 'uye', type: 'user' },
    { name: 'kayit_no', type: 'integer' },
  ],
  requiredPerms: [PermissionFlagsBits.ModerateMembers],
  async execute(ctx) {
    const member = requireMember(ctx);
    const caseId = Number(ctx.args.kayit_no);
    const targetCase = getCase(ctx.guild.id, caseId);

    if (!targetCase || targetCase.type !== 'WARN' || targetCase.targetId !== member.id) {
      throw new UserError('Bu üye için bu numaraya ait bir uyarı kaydı bulunamadı.');
    }

    const removed = deactivateWarningByCase(ctx.guild.id, caseId);
    if (!removed) throw new UserError('Bu uyarı zaten kaldırılmış.');

    createCase({
      guildId: ctx.guild.id,
      type: 'WARNCLEAR',
      targetId: member.id,
      actorId: ctx.member.id,
      reason: `Uyarı #${caseId} kaldırıldı`,
    });

    await sendLog(ctx.guild, 'MOD', {
      title: 'Uyarı kaldırıldı',
      accent: BRAND.success,
      fields: [
        ['Üye', `${member.user.tag} (\`${member.id}\`)`],
        ['Uyarı numarası', `#${caseId}`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Uyarı kaldırıldı',
          fields: [
            ['Üye', `<@${member.id}>`],
            ['Uyarı numarası', `#${caseId}`],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

const purge = {
  name: 'temizle',
  aliases: ['sil', 'purge'],
  description: 'Kanaldan toplu mesaj siler',
  category: 'moderasyon',
  options: [
    { name: 'adet', description: 'Silinecek mesaj sayisi (1-100)', type: 'integer', required: true, minValue: 1, maxValue: 100 },
    { name: 'uye', description: 'Sadece bu uyenin mesajlari', type: 'user' },
  ],
  args: [
    { name: 'adet', type: 'integer' },
    { name: 'uye', type: 'user', optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ManageMessages],
  cooldownMs: 5_000,
  async execute(ctx) {
    const channel = ctx.channel;
    if (!channel || typeof channel.bulkDelete !== 'function') {
      throw new UserError('Bu kanalda toplu mesaj silinemez.');
    }

    const amount = Math.min(100, Math.max(1, Number(ctx.args.adet)));
    const targetMember = ctx.args.uye instanceof GuildMember ? ctx.args.uye : null;
    const commandMessageId = ctx.message?.id;

    const fetched = await channel.messages.fetch({
      limit: 100,
      ...(commandMessageId ? { before: commandMessageId } : {}),
    });

    let messages = [...fetched.values()];
    if (targetMember) {
      messages = messages.filter((message) => message.author?.id === targetMember.id);
    }
    messages = messages.slice(0, amount);

    if (!messages.length) throw new UserError('Silinecek mesaj bulunamadi.');

    markAuditMarker(`PURGE:${channel.id}`);
    const deleted = await channel.bulkDelete(messages, true);

    const record = createCase({
      guildId: ctx.guild.id,
      type: 'PURGE',
      targetId: targetMember?.id ?? null,
      actorId: ctx.member.id,
      reason: `${deleted.size} mesaj silindi`,
      channelId: channel.id,
    });

    await sendLog(ctx.guild, 'MOD', {
      title: 'Mesajlar temizlendi',
      accent: BRAND.warning,
      fields: [
        ['Kanal', `<#${channel.id}>`],
        ['Silinen', `${deleted.size}`],
        ['Hedef uye', targetMember ? `<@${targetMember.id}>` : 'hepsi'],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
      ],
    });

    await sendLog(ctx.guild, 'MESSAGE', {
      title: 'Toplu mesaj silme',
      accent: BRAND.warning,
      body: renderDeletedMessages(messages),
      rawBody: true,
      fields: [
        ['Kanal', `<#${channel.id}>`],
        ['Silinen mesaj', `${deleted.size}`],
        ['Önceki kayıt', `#${record.id}`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
      ],
    });

    if (ctx.source === 'prefix') {
      const reply = await ctx.reply({ content: toTurkish(`✅ ${deleted.size} mesaj silindi.`) }).catch(() => null);

      await ctx.message?.delete().catch(() => undefined);

      const message = reply;
      if (message?.delete) {
        const timer = setTimeout(() => {
          void message.delete?.().catch(() => undefined);
        }, 4000);
        timer.unref?.();
      }
      return;
    }

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Mesajlar silindi',
          fields: [
            ['Kanal', `<#${channel.id}>`],
            ['Silinen', `${deleted.size}`],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

const slowmode = {
  name: 'yavaslat',
  aliases: ['slowmode'],
  description: 'Kanala yavas mod uygular (0 kapatir)',
  category: 'moderasyon',
  options: [
    { name: 'saniye', description: 'Saniye (0-21600)', type: 'integer', required: true, minValue: 0, maxValue: 21600 },
    { name: 'kanal', description: 'Hedef kanal (varsayilan: bu kanal)', type: 'channel' },
  ],
  args: [
    { name: 'saniye', type: 'integer' },
    { name: 'kanal', type: 'channel', optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  async execute(ctx) {
    const seconds = Math.min(21_600, Math.max(0, Number(ctx.args.saniye)));
    const channelId = (typeof ctx.args.kanal === 'string' ? ctx.args.kanal : ctx.args.kanal?.id) ?? ctx.channel?.id;
    if (!channelId) throw new UserError('Kanal belirt.');

    const channel = ctx.guild.channels.cache.get(channelId) ?? (await ctx.guild.channels.fetch(channelId).catch(() => null));
    if (!channel || typeof channel.setRateLimitPerUser !== 'function') {
      throw new UserError('Bu kanala yavas mod uygulanamaz.');
    }

    await channel.setRateLimitPerUser(seconds, `${ctx.member.user.tag}: yavas mod`);

    createCase({
      guildId: ctx.guild.id,
      type: 'SLOWMODE',
      actorId: ctx.member.id,
      reason: `${seconds} saniye`,
      channelId: channel.id,
    });

    await sendLog(ctx.guild, 'MOD', {
      title: 'Yavas mod guncellendi',
      accent: BRAND.info,
      fields: [
        ['Kanal', `<#${channel.id}>`],
        ['Deger', seconds ? `${seconds} saniye` : 'kapali'],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Yavas mod guncellendi',
          fields: [
            ['Kanal', `<#${channel.id}>`],
            ['Deger', seconds ? `${seconds} saniye` : 'kapali'],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

export const moderationCommands = [
  ban,
  unban,
  kick,
  mute,
  unmute,
  warn,
  history,
  warnRemove,
  purge,
  slowmode,
];
