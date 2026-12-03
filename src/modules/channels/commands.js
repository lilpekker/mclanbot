import { ChannelType, GuildChannel, PermissionFlagsBits } from 'discord.js';
import { BRAND, panel } from '../../core/ui/kit.js';
import { UserError } from '../../core/errors.js';
import { createCase } from '../../db/repos/cases.js';
import { markAuditMarker } from '../../db/repos/logConfig.js';
import { sendLog } from '../logs/router.js';
import { lockChannel, unlockChannel } from './lockService.js';

function channelIdOf(ctx) {
  const raw = ctx.args.kanal;
  if (!raw) return ctx.channel?.id ?? null;
  if (typeof raw === 'string') return raw;
  return raw.id;
}

async function resolveChannel(ctx) {
  const channelId = channelIdOf(ctx);
  if (!channelId) throw new UserError('Kanal belirt.');

  const cached = ctx.guild.channels.cache.get(channelId);
  const channel = cached ?? (await ctx.guild.channels.fetch(channelId).catch(() => null));
  if (!channel) throw new UserError('Kanal bulunamadi.');
  if (!(channel instanceof GuildChannel)) throw new UserError('Bu kanal turu desteklenmiyor.');
  return channel;
}

const lock = {
  name: 'kilit',
  aliases: ['kilitle', 'lock'],
  description: 'Kanali uyelere kapatir (kilit oncesi izinler kaydedilir)',
  category: 'kanal',
  options: [
    { name: 'kanal', description: 'Kilitlenecek kanal (varsayilan: bu kanal)', type: 'channel' },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'kanal', type: 'channel', optional: true },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  async execute(ctx) {
    const channel = await resolveChannel(ctx);
    const result = await lockChannel(ctx.guild, channel, ctx.member.id, ctx.args.sebep ?? null);

    if (result.alreadyLocked) {
      throw new UserError('Bu kanal zaten kilitli. Acmak icin `/kilit-ac` kullan.');
    }

    createCase({
      guildId: ctx.guild.id,
      type: 'LOCK',
      actorId: ctx.member.id,
      reason: ctx.args.sebep ?? null,
      channelId: channel.id,
    });

    await sendLog(ctx.guild, 'MOD', {
      title: 'Kanal kilitlendi',
      accent: BRAND.warning,
      fields: [
        ['Kanal', `<#${channel.id}>`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
        ['Sebep', ctx.args.sebep ?? 'belirtilmedi'],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Kanal kilitlendi',
          fields: [
            ['Kanal', `<#${channel.id}>`],
            ['Sebep', ctx.args.sebep ?? 'belirtilmedi'],
          ],
          footer: 'Acarken onceki izinler birebir geri yuklenir.',
        }),
      ],
      ephemeral: true,
    });
  },
};

const unlock = {
  name: 'kilit-ac',
  aliases: ['kilitaç', 'kilitac', 'unlock'],
  description: 'Kilitli kanalin izinlerini eski haline dondurur',
  category: 'kanal',
  options: [
    { name: 'kanal', description: 'Kilidi acilacak kanal (varsayilan: bu kanal)', type: 'channel' },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'kanal', type: 'channel', optional: true },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  async execute(ctx) {
    const channel = await resolveChannel(ctx);
    const unlocked = await unlockChannel(ctx.guild, channel, ctx.args.sebep ?? null);
    if (!unlocked) throw new UserError('Bu kanal kilitli degil.');

    createCase({
      guildId: ctx.guild.id,
      type: 'UNLOCK',
      actorId: ctx.member.id,
      reason: ctx.args.sebep ?? null,
      channelId: channel.id,
    });

    await sendLog(ctx.guild, 'MOD', {
      title: 'Kanal kilidi acildi',
      accent: BRAND.success,
      fields: [
        ['Kanal', `<#${channel.id}>`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Kanal kilidi acildi',
          fields: [['Kanal', `<#${channel.id}>`]],
        }),
      ],
      ephemeral: true,
    });
  },
};

const create = {
  name: 'kanalolustur',
  aliases: ['kanalac', 'createchannel'],
  description: 'Yeni bir kanal olusturur',
  category: 'kanal',
  options: [
    { name: 'isim', description: 'Kanal adi', type: 'string', required: true },
    {
      name: 'tur',
      description: 'Kanal turu',
      type: 'string',
      choices: [
        { name: 'Metin', value: 'metin' },
        { name: 'Ses', value: 'ses' },
        { name: 'Kategori', value: 'kategori' },
      ],
    },
    { name: 'kategori', description: 'Ust kategori', type: 'channel' },
  ],
  args: [
    { name: 'isim', type: 'string' },
    { name: 'tur', type: 'string', optional: true },
    { name: 'kategori', type: 'channel', optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  async execute(ctx) {
    const rawName = String(ctx.args.isim ?? '').trim();
    if (!rawName) throw new UserError('Kanal adi bos olamaz.');

    const name = rawName.slice(0, 100);
    const tur = String(ctx.args.tur ?? 'metin').toLocaleLowerCase('tr');
    const type =
      tur === 'ses'
        ? ChannelType.GuildVoice
        : tur === 'kategori'
          ? ChannelType.GuildCategory
          : ChannelType.GuildText;

    const categoryId = typeof ctx.args.kategori === 'string' ? ctx.args.kategori : ctx.args.kategori?.id;
    let parent;
    if (categoryId) {
      const category = ctx.guild.channels.cache.get(categoryId);
      if (!category || category.type !== ChannelType.GuildCategory) {
        throw new UserError('Gecerli bir kategori sec.');
      }
      if (type === ChannelType.GuildCategory) {
        throw new UserError('Kategori kanali baska bir kategori altina eklenemez.');
      }
      parent = category.id;
    }

    const channel = await ctx.guild.channels.create({
      name,
      type,
      parent,
      reason: `${ctx.member.user.tag}: kanal olusturdu`,
    });

    createCase({
      guildId: ctx.guild.id,
      type: 'CHANNEL_CREATE',
      actorId: ctx.member.id,
      reason: name,
      channelId: channel.id,
    });

    await sendLog(ctx.guild, 'SERVER', {
      title: 'Kanal olusturuldu',
      accent: BRAND.success,
      fields: [
        ['Kanal', `<#${channel.id}>`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Kanal olusturuldu',
          fields: [
            ['Kanal', `<#${channel.id}>`],
            ['Ad', channel.name],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

const remove = {
  name: 'kanalsil',
  aliases: ['kanalkapat', 'deletechannel'],
  description: 'Kanali siler',
  category: 'kanal',
  options: [
    { name: 'kanal', description: 'Silinecek kanal', type: 'channel', required: true },
    { name: 'sebep', description: 'Sebep', type: 'string' },
  ],
  args: [
    { name: 'kanal', type: 'channel' },
    { name: 'sebep', type: 'string', rest: true, optional: true },
  ],
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  async execute(ctx) {
    const channel = await resolveChannel(ctx);

    createCase({
      guildId: ctx.guild.id,
      type: 'CHANNEL_DELETE',
      actorId: ctx.member.id,
      reason: ctx.args.sebep ?? null,
      channelId: channel.id,
    });

    markAuditMarker(`CHANNEL_DELETE:${channel.id}`);

    await sendLog(ctx.guild, 'SERVER', {
      title: 'Kanal silindi',
      accent: BRAND.danger,
      fields: [
        ['Kanal', `${channel.name} (\`${channel.id}\`)`],
        ['Yetkili', `${ctx.member.user.tag} (\`${ctx.member.id}\`)`],
        ['Sebep', ctx.args.sebep ?? 'belirtilmedi'],
      ],
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Kanal silindi',
          fields: [['Ad', channel.name]],
        }),
      ],
      ephemeral: true,
    });

    await channel.delete(`${ctx.member.user.tag}: ${ctx.args.sebep ?? 'kanal silindi'}`);
  },
};

export const channelCommands = [lock, unlock, create, remove];
