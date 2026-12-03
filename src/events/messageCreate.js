import { handlePrefixCommand } from '../core/dispatch.js';
import { moduleLogger } from '../core/logger.js';
import { getTicketByChannel, touchTicket } from '../db/repos/tickets.js';

const log = moduleLogger('message');

const activityThrottle = new Map();
const TOUCH_INTERVAL_MS = 30_000;

export function registerMessageEvents(client) {
  client.on('messageCreate', (message) => {
    if (!message.inGuild() || message.author.bot) return;

    const ticket = getTicketByChannel(message.channelId);
    if (ticket && ticket.status === 'open') {
      const last = activityThrottle.get(message.channelId) ?? 0;
      if (Date.now() - last > TOUCH_INTERVAL_MS) {
        activityThrottle.set(message.channelId, Date.now());
        touchTicket(message.channelId);
      }
    }

    void handlePrefixCommand(client, message).catch((error) => {
      log.warn({ err: error }, 'prefix komutu islenemedi');
    });
  });
}
