import { moduleLogger } from '../core/logger.js';
import { env } from '../core/env.js';
import { config } from '../core/config.js';
import { registerTask } from '../core/scheduler.js';
import { backupDatabase } from '../db/index.js';
import { getSettings } from '../db/repos/settings.js';
import { deactivateExpiredTimeouts } from '../db/repos/cases.js';
import { reconcileVoiceSessions } from '../modules/voice/tracking.js';
import { checkInactiveTickets } from '../modules/tickets/inactivity.js';
import { setupTicketPanel } from '../modules/tickets/service.js';
import { runRetention } from '../modules/logs/retention.js';

const log = moduleLogger('ready');
const DAY_MS = 86_400_000;

export function registerReadyEvent(client) {
  client.once('clientReady', () => {
    const user = client.user;
    log.info({ tag: user?.tag, guilds: client.guilds.cache.size }, `${config.botName} hazir`);

    const desiredName = String(config.botName ?? '').trim();
    if (user && desiredName.length >= 2 && desiredName.length <= 32 && user.username !== desiredName) {
      void user
        .setUsername(desiredName)
        .then(() => log.info({ name: desiredName }, 'bot kullanici adi .env degerine gore guncellendi'))
        .catch((error) => log.warn({ err: error }, 'bot kullanici adi guncellenemedi'));
    }

    user?.setPresence({
      status: 'online',
      activities: [{ name: `/yardim • ${config.botName.toLocaleLowerCase('tr')}` }],
    });

    try {
      reconcileVoiceSessions(client);
    } catch (error) {
      log.warn({ err: error }, 'ses oturumlari yeniden kurulamadi');
    }

    const guild = client.guilds.cache.get(env.GUILD_ID);
    const settings = getSettings(env.GUILD_ID);
    if (guild && settings.ticketPanelChannelId) {
      void setupTicketPanel(guild, settings.ticketPanelChannelId)
        .then((result) =>
          log.info({ updated: result.updated, channelId: result.channelId }, 'ticket paneli yenilendi'),
        )
        .catch((error) => log.warn({ err: error }, 'ticket paneli yenilenemedi'));
    }

    registerTask({
      name: 'ticket-inactivity',
      intervalMs: 10 * 60_000,
      immediate: true,
      run: () => checkInactiveTickets(client),
    });

    registerTask({
      name: 'timeout-expiry',
      intervalMs: 15 * 60_000,
      immediate: true,
      run: async () => {
        deactivateExpiredTimeouts(env.GUILD_ID);
      },
    });

    registerTask({
      name: 'log-retention',
      intervalMs: DAY_MS,
      run: async () => {
        const current = getSettings(env.GUILD_ID);
        runRetention(current.attachmentRetentionDays);
      },
    });

    registerTask({
      name: 'database-backup',
      intervalMs: DAY_MS,
      run: async () => {
        const target = backupDatabase();
        log.info({ target }, 'veritabani yedegi alindi');
      },
    });
  });
}
