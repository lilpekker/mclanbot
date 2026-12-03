import { GuildMember } from 'discord.js';
import { BRAND, panel } from '../../core/ui/kit.js';
import { formatDuration, timestamp } from '../../core/time.js';
import { UserError } from '../../core/errors.js';
import { listOpenTickets } from '../../db/repos/tickets.js';
import { getLogChannels } from '../../db/repos/logConfig.js';
import { countAllCases } from '../../db/repos/cases.js';
import { config } from '../../core/config.js';

const CATEGORY_LABELS = {
  moderasyon: 'Moderasyon',
  kanal: 'Kanal Yonetimi',
  ticket: 'Ticket',
  log: 'Loglama',
  ses: 'Ses',
  ayar: 'Ayarlar',
  yardim: 'Yardim',
  util: 'Araclar',
};

const help = {
  name: 'yardim',
  aliases: ['yardım', 'help', 'komutlar'],
  description: 'Tum komutlari listeler',
  category: 'yardim',
  options: [],
  async execute(ctx) {
    const groups = new Map();

    for (const command of ctx.client.commands.values()) {
      const label = CATEGORY_LABELS[command.category] ?? command.category;
      const line = `**/${command.name}** — ${command.description}`;
      const list = groups.get(label) ?? [];
      list.push(line);
      groups.set(label, list);
    }

    const body = [...groups.entries()]
      .map(([label, lines]) => `### ${label}\n${lines.join('\n')}`)
      .join('\n');

    const safeBody = body.length > 3900 ? `${body.slice(0, 3900)}\n...` : body;

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.primary,
          title: `${config.botName} komutlari`,
          body: safeBody,
          fields: [
            ['Prefix', '`' + ctx.settings.prefix + '`'],
            ['Toplam komut', `${ctx.client.commands.size}`],
          ],
          footer: 'Ornek: /ban @uye sebep veya !ban @uye sebep',
        }),
      ],
      ephemeral: true,
    });
  },
};

const ping = {
  name: 'ping',
  description: 'Bot gecikmesini gosterir',
  category: 'util',
  async execute(ctx) {
    const started = Date.now();
    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: 'Pong!',
          fields: [['WebSocket', `${Math.round(ctx.client.ws.ping)} ms`]],
        }),
      ],
      ephemeral: true,
    });

    const elapsed = Date.now() - started;
    ctx.logger.debug({ elapsed }, 'ping olculdu');
  },
};

const userinfo = {
  name: 'kullanici-bilgi',
  aliases: ['kullanici', 'userinfo'],
  description: 'Kullanici hakkinda bilgi gosterir',
  category: 'util',
  options: [{ name: 'uye', description: 'Bilgisi goruntulenecek uye', type: 'user' }],
  args: [{ name: 'uye', type: 'user', optional: true }],
  async execute(ctx) {
    const target = ctx.args.uye instanceof GuildMember ? ctx.args.uye : ctx.member;
    const roles = target.roles.cache
      .filter((role) => role.id !== ctx.guild.roles.everyone.id)
      .sort((a, b) => b.position - a.position)
      .map((role) => `<@&${role.id}>`)
      .slice(0, 10);

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: target.user.tag,
          thumb: target.displayAvatarURL({ size: 128 }),
          fields: [
            ['ID', '`' + target.id + '`'],
            ['Takma ad', target.nickname ?? '*yok*'],
            ['Hesap', timestamp(target.user.createdTimestamp)],
            ['Katilma', target.joinedTimestamp ? timestamp(target.joinedTimestamp) : '-'],
            ['En yuksek rol', `<@&${target.roles.highest.id}>`],
            ['Roller', roles.join(', ') || '*yok*'],
            ['Timeout', target.isCommunicationDisabled() ? 'aktif' : 'yok'],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

const serverinfo = {
  name: 'sunucu-bilgi',
  aliases: ['sunucu', 'serverinfo'],
  description: 'Sunucu hakkinda bilgi gosterir',
  category: 'util',
  async execute(ctx) {
    const guild = ctx.guild;
    const owner = await guild.fetchOwner().catch(() => null);

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: guild.name,
          thumb: guild.iconURL({ size: 128 }) ?? undefined,
          fields: [
            ['ID', '`' + guild.id + '`'],
            ['Sahip', owner ? `${owner.user.tag}` : '*bilinmiyor*'],
            ['Uye', `${guild.memberCount}`],
            ['Kanal', `${guild.channels.cache.size}`],
            ['Rol', `${guild.roles.cache.size}`],
            ['Olusturulma', timestamp(guild.createdTimestamp)],
            ['Boost', `seviye ${guild.premiumTier} • ${guild.premiumSubscriptionCount ?? 0} takviye`],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

const avatar = {
  name: 'avatar',
  description: 'Kullanicinin avatarini gosterir',
  category: 'util',
  options: [{ name: 'uye', description: 'Avatarı goruntulenecek uye', type: 'user' }],
  args: [{ name: 'uye', type: 'user', optional: true }],
  async execute(ctx) {
    const target = ctx.args.uye instanceof GuildMember ? ctx.args.uye : ctx.member;

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: `${target.user.username} avatar`,
          thumb: target.displayAvatarURL({ size: 256 }),
          body: `[Tam boyut](${target.displayAvatarURL({ size: 4096 })})`,
          fields: [
            ['Sunucu avatar', target.displayAvatarURL({ size: 256 }) !== target.user.displayAvatarURL({ size: 256 }) ? 'var' : 'yok'],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

const owner = {
  name: 'owner',
  aliases: ['sahip', 'sunucusahibi'],
  description: 'Sunucu sahibini gösterir',
  category: 'util',
  async execute(ctx) {
    const ownerMember = await ctx.guild.fetchOwner().catch(() => null);
    if (!ownerMember) throw new UserError('Sunucu sahibi bilgisi alınamadı.');

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: 'Sunucu Sahibi',
          thumb: ownerMember.displayAvatarURL({ size: 128 }),
          fields: [
            ['Kullanıcı', ownerMember.user.tag],
            ['ID', '`' + ownerMember.id + '`'],
            ['Bahsetme', `<@${ownerMember.id}>`],
            ['Katılma', ownerMember.joinedTimestamp ? timestamp(ownerMember.joinedTimestamp) : '-'],
            ['Yapımcı', config.maker],
          ],
          footer: `${config.botName} • ${config.maker}`,
        }),
      ],
      ephemeral: true,
    });
  },
};

const debug = {
  name: 'debug',
  description: 'Botun calisma durumunu gosterir',
  category: 'util',
  ownerOnly: true,
  async execute(ctx) {
    const logs = getLogChannels(ctx.guild.id);
    const logCount = Object.keys(logs).length;

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.neutral,
          title: `${config.botName} durumu`,
          fields: [
            ['Calisma suresi', formatDuration(Math.round(process.uptime() * 1000))],
            ['WebSocket', `${Math.round(ctx.client.ws.ping)} ms`],
            ['Komut', `${ctx.client.commands.size} slash • ${ctx.client.prefixCommands.size} prefix`],
            ['Ses oturumu', `${ctx.client.voiceSessions.size}`],
            ['Acik bilet', `${listOpenTickets(ctx.guild.id).length}`],
            ['Kayıtlı işlem', `${countAllCases(ctx.guild.id)}`],
            ['Log kanali', `${logCount}`],
            ['Yapımcı', config.maker],
          ],
          footer: 'Sadece bot sahibi gorebilir.',
        }),
      ],
      ephemeral: true,
    });
  },
};

export const utilityCommands = [help, ping, userinfo, serverinfo, avatar, owner, debug];
