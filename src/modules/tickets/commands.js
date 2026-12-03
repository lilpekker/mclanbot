import { GuildMember, PermissionFlagsBits } from 'discord.js';
import { BRAND, panel } from '../../core/ui/kit.js';
import { UserError } from '../../core/errors.js';
import { timestamp } from '../../core/time.js';
import {
  clearTicketTypes,
  getTicketByChannel,
  listOpenTickets,
} from '../../db/repos/tickets.js';
import { getSettings, updateSettings } from '../../db/repos/settings.js';
import { setupTicketPanel, closeTicket } from './service.js';

function memberOf(ctx) {
  const value = ctx.args.uye;
  if (value instanceof GuildMember) return value;
  throw new UserError('Gecerli bir uye sec.');
}

const ticketSetup = {
  name: 'ticketkur',
  aliases: ['ticketpanel'],
  description: 'Ticket panelini kurar veya gunceller',
  category: 'ticket',
  requireRole: 'admin',
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  defer: 'public',
  options: [{ name: 'kanal', description: 'Panelin gonderilecegi kanal', type: 'channel' }],
  args: [{ name: 'kanal', type: 'channel', optional: true }],
  async execute(ctx) {
    const raw = ctx.args.kanal;
    const channelId = (typeof raw === 'string' ? raw : raw?.id) ?? ctx.channel?.id ?? null;

    const result = await setupTicketPanel(ctx.guild, channelId);

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Ticket sistemi hazir',
          fields: [
            ['Panel', `<#${result.channelId}>`],
            ['Islem', result.updated ? 'Mevcut panel guncellendi' : 'Yeni panel gonderildi'],
            ['Bilet turu', `${result.typeCount}`],
          ],
          footer: 'Turlere gore yetkili rolunu /ayarlar ile kontrol edebilirsin.',
        }),
      ],
    });
  },
};

const ticketReset = {
  name: 'ticketsil',
  description: 'Ticket ayarlarini sifirlar ve paneli kaldirir',
  category: 'ticket',
  requireRole: 'admin',
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  options: [{ name: 'onay', description: 'Gercekten silmek istiyor musun?', type: 'boolean', required: true }],
  args: [{ name: 'onay', type: 'boolean' }],
  async execute(ctx) {
    if (!ctx.args.onay) {
      await ctx.reply({ components: [panel({ accent: BRAND.neutral, title: 'Iptal edildi' })], ephemeral: true });
      return;
    }

    const settings = getSettings(ctx.guild.id);

    if (settings.ticketPanelChannelId && settings.ticketPanelMessageId) {
      const channel = ctx.guild.channels.cache.get(settings.ticketPanelChannelId);
      if (channel && 'messages' in channel) {
        const message = await channel.messages
          .fetch(settings.ticketPanelMessageId)
          .catch(() => null);
        await message?.delete().catch(() => undefined);
      }
    }

    clearTicketTypes(ctx.guild.id);
    updateSettings(ctx.guild.id, {
      ticketPanelChannelId: null,
      ticketPanelMessageId: null,
      ticketCategoryId: null,
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.danger,
          title: 'Ticket sistemi sifirlandi',
          body: 'Panel kaldirildi ve bilet turleri silindi. Yeniden kurmak icin `/ticketkur`.',
        }),
      ],
      ephemeral: true,
    });
  },
};

const ticketList = {
  name: 'biletler',
  description: 'Acik biletleri listeler',
  category: 'ticket',
  requireRole: 'staff',
  async execute(ctx) {
    const tickets = listOpenTickets(ctx.guild.id);

    if (!tickets.length) {
      await ctx.reply({
        components: [panel({ accent: BRAND.info, title: 'Acik bilet yok', body: 'Su anda bekleyen bilet bulunmuyor.' })],
        ephemeral: true,
      });
      return;
    }

    const lines = tickets
      .slice(0, 15)
      .map(
        (ticket) =>
          `**#${ticket.id}** <#${ticket.channelId}> • <@${ticket.ownerId}> • ${timestamp(ticket.createdAt, 'R')}${ticket.claimedBy ? ` • ustlenen <@${ticket.claimedBy}>` : ''}`,
      )
      .join('\n');

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.primary,
          title: 'Acik biletler',
          body: lines,
          fields: [['Toplam', `${tickets.length}`]],
        }),
      ],
      ephemeral: true,
    });
  },
};

const ticketClose = {
  name: 'biletkapat',
  description: 'Bulundugun kanaldaki bileti kapatir',
  category: 'ticket',
  requireRole: 'staff',
  defer: 'ephemeral',
  options: [{ name: 'sebep', description: 'Kapatma sebebi', type: 'string' }],
  args: [{ name: 'sebep', type: 'string', rest: true, optional: true }],
  async execute(ctx) {
    if (!ctx.channel) throw new UserError('Bu komut bir kanalda kullanilmali.');

    const ticket = getTicketByChannel(ctx.channel.id);
    if (!ticket || ticket.status !== 'open') throw new UserError('Bu kanalda acik bir bilet yok.');

    const result = await closeTicket({
      guild: ctx.guild,
      ticket,
      actorId: ctx.member.id,
      actorTag: ctx.member.user.tag,
      reason: ctx.args.sebep ?? null,
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Bilet kapatildi',
          fields: [
            ['Bilet', `#${ticket.id}`],
            ['Mesaj', `${result.messageCount}`],
          ],
          footer: 'Transcript ticket-log kanalina gonderildi.',
        }),
      ],
    });
  },
};

const ticketAdd = {
  name: 'biletekle',
  description: 'Bilete bir uye ekler',
  category: 'ticket',
  requireRole: 'staff',
  options: [{ name: 'uye', description: 'Eklenecek uye', type: 'user', required: true }],
  args: [{ name: 'uye', type: 'user' }],
  async execute(ctx) {
    if (!ctx.channel) throw new UserError('Bu komut bir kanalda kullanilmali.');
    const ticket = getTicketByChannel(ctx.channel.id);
    if (!ticket) throw new UserError('Bu kanalda bilet yok.');

    const member = memberOf(ctx);
    const channel = ctx.channel;
    if (typeof channel.permissionOverwrites?.edit !== 'function') {
      throw new UserError('Bu kanalda izin duzenlenemiyor.');
    }

    await channel.permissionOverwrites.edit(member.id, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      AttachFiles: true,
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Uye eklendi',
          fields: [['Uye', `<@${member.id}>`], ['Bilet', `#${ticket.id}`]],
        }),
      ],
      ephemeral: true,
    });
  },
};

const ticketRemove = {
  name: 'biletkaldir',
  description: 'Bilete eklenmis bir uyeyi cikarir',
  category: 'ticket',
  requireRole: 'staff',
  options: [{ name: 'uye', description: 'Cikarilacak uye', type: 'user', required: true }],
  args: [{ name: 'uye', type: 'user' }],
  async execute(ctx) {
    if (!ctx.channel) throw new UserError('Bu komut bir kanalda kullanilmali.');
    const ticket = getTicketByChannel(ctx.channel.id);
    if (!ticket) throw new UserError('Bu kanalda bilet yok.');

    const member = memberOf(ctx);
    if (member.id === ticket.ownerId) throw new UserError('Bilet sahibi cikarilamaz.');

    const channel = ctx.channel;
    if (typeof channel.permissionOverwrites?.edit !== 'function') {
      throw new UserError('Bu kanalda izin duzenlenemiyor.');
    }

    await channel.permissionOverwrites.edit(member.id, {
      ViewChannel: false,
      SendMessages: false,
      ReadMessageHistory: false,
    });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.warning,
          title: 'Uye cikarildi',
          fields: [['Uye', `<@${member.id}>`], ['Bilet', `#${ticket.id}`]],
        }),
      ],
      ephemeral: true,
    });
  },
};

export const ticketCommands = [ticketSetup, ticketReset, ticketList, ticketClose, ticketAdd, ticketRemove];
