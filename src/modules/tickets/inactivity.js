import { MessageFlags } from 'discord.js';
import { env } from '../../core/env.js';
import { listOpenTickets, updateTicket } from '../../db/repos/tickets.js';
import { BRAND, panel } from '../../core/ui/kit.js';
import { moduleLogger } from '../../core/logger.js';
import { closeTicket } from './service.js';
import { config } from '../../core/config.js';

const log = moduleLogger('ticket-inactivity');

const WARN_AFTER_MS = 48 * 3_600_000;
const CLOSE_AFTER_MS = 72 * 3_600_000;

export async function checkInactiveTickets(client) {
  const guild = client.guilds.cache.get(env.GUILD_ID);
  if (!guild) return;

  const now = Date.now();
  const tickets = listOpenTickets(guild.id);

  for (const ticket of tickets) {
    const idleMs = now - ticket.lastActivityAt;
    if (idleMs < WARN_AFTER_MS) continue;

    const channel =
      guild.channels.cache.get(ticket.channelId) ??
      (await guild.channels.fetch(ticket.channelId).catch(() => null));

    if (!channel || !channel.isTextBased() || channel.isDMBased()) {
      updateTicket(guild.id, ticket.id, {
        status: 'closed',
        closedAt: now,
        closedBy: client.user?.id ?? null,
        closeReason: 'Kanal bulunamadi',
      });
      continue;
    }

    if (idleMs >= CLOSE_AFTER_MS) {
      try {
        await closeTicket({
          guild,
          ticket,
          actorId: client.user?.id ?? '0',
          actorTag: config.botName,
          reason: '72 saat hareketsizlik',
        });
        log.info({ ticketId: ticket.id }, 'hareketsiz ticket kapatildi');
      } catch (error) {
        log.warn({ err: error, ticketId: ticket.id }, 'ticket otomatik kapatilamadi');
      }
      continue;
    }

    if (ticket.inactivityWarnedAt) continue;

    await channel
      .send({
        components: [
          panel({
            accent: BRAND.warning,
            title: 'Bilet hareketsiz',
            body: 'Bu bilet 48 saattir mesaj almadi. 24 saat icinde cevap gelmezse otomatik kapatilacak.',
            footer: 'Devam etmek icin bu kanala yazman yeterli.',
          }),
        ],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      })
      .catch(() => undefined);

    updateTicket(guild.id, ticket.id, { inactivityWarnedAt: Date.now() });
  }
}
