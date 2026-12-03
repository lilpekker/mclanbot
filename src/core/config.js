import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULTS = {
  botName: 'ClanBot',
  maker: 'lilpekker',
  prefixes: ['!', 'm!', 'e!', 'c!'],
  databaseFile: 'clanbot.sqlite',
  backupPrefix: 'clanbot',
  embedColor: '#5865F2',
};

function candidatePaths() {
  const candidates = [];
  if (process.env.CLANBOT_CONFIG) {
    candidates.push(path.resolve(process.env.CLANBOT_CONFIG));
  }
  candidates.push(path.resolve(process.cwd(), 'config.json'));
  candidates.push(path.resolve(process.cwd(), '..', 'config.json'));
  return candidates;
}

function loadConfig() {
  let loaded = { ...DEFAULTS };

  for (const file of candidatePaths()) {
    try {
      if (!fs.existsSync(file)) continue;
      const raw = fs.readFileSync(file, 'utf8');
      loaded = { ...DEFAULTS, ...JSON.parse(raw) };
      break;
    } catch {
      // Bozuk veya okunamayan dosyayi gec, sonraki adaya bak.
    }
  }

  // .env icindeki BOT_NAME, config.json degerinden onceliklidir.
  const envBotName = process.env.BOT_NAME?.trim();
  if (envBotName) {
    loaded.botName = envBotName;
  }

  return loaded;
}

export const config = loadConfig();

export function embedColorNumber() {
  const raw = String(config.embedColor ?? DEFAULTS.embedColor).replace('#', '');
  const parsed = Number.parseInt(raw, 16);
  return Number.isFinite(parsed) ? parsed : 0x5865f2;
}
