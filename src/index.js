import { env } from './core/env.js';
import { logger } from './core/logger.js';
import { closeDatabase, runMigrations } from './db/index.js';
import { closeAllOpenSessions } from './db/repos/voice.js';
import { stopAllTasks } from './core/scheduler.js';
import { ClanClient } from './core/client.js';
import { registerCommands } from './commands.js';
import { registerInteractionEvents } from './events/interactionCreate.js';
import { registerMessageEvents } from './events/messageCreate.js';
import { registerReadyEvent } from './events/ready.js';
import { registerLogEvents } from './modules/logs/events.js';
import { registerWelcomeEvents } from './modules/welcome/events.js';
import { registerVoiceTracking } from './modules/voice/tracking.js';

runMigrations();

const client = new ClanClient();

registerCommands(client);
registerInteractionEvents(client);
registerMessageEvents(client);
registerReadyEvent(client);
registerLogEvents(client);
registerWelcomeEvents(client);
registerVoiceTracking(client);

let shuttingDown = false;

function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.warn({ reason }, 'kapaniyor');

  try {
    stopAllTasks();
    closeAllOpenSessions(Date.now(), false);
  } catch (error) {
    logger.warn({ err: error }, 'kapanis sirasinda hata');
  }

  void client.destroy().catch(() => undefined);
  closeDatabase();

  setTimeout(() => process.exit(0), 300).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'yakalanmamis promise reddi');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'yakalanmamis istisna');
});

client.on('error', (error) => {
  logger.error({ err: error }, 'discord istemci hatasi');
});

client.on('warn', (message) => {
  logger.warn({ message }, 'discord uyarisi');
});

void client.login(env.DISCORD_TOKEN).catch((error) => {
  logger.fatal({ err: error }, 'giris yapilamadi');
  process.exit(1);
});
