import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { config } from '../core/config.js';

export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), 'data');
export const ATTACHMENTS_DIR = path.join(DATA_DIR, 'attachments');
export const TRANSCRIPTS_DIR = path.join(DATA_DIR, 'transcripts');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

function ensureDirectories() {
  for (const dir of [DATA_DIR, ATTACHMENTS_DIR, TRANSCRIPTS_DIR, BACKUPS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const databaseFile = process.env.DATABASE_FILE ?? path.join(DATA_DIR, config.databaseFile ?? 'clanbot.sqlite');
if (databaseFile !== ':memory:') {
  ensureDirectories();
}

export const db = new Database(databaseFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

function migrationsDirectory() {
  const candidates = [];
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.join(here, 'migrations'));
  } catch {
    // import.meta.url kullanilamiyorsa asagidaki yollar denenir.
  }
  candidates.push(path.join(process.cwd(), 'dist/db/migrations'));
  candidates.push(path.join(process.cwd(), 'src/db/migrations'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  throw new Error(`Migration dizini bulunamadi. Denenen yollar: ${candidates.join(', ')}`);
}

export function runMigrations() {
  const migrationsDir = migrationsDirectory();
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)',
  );

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((row) => row.version),
  );

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const apply = db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(file, Date.now());
    });
    apply();
  }
}

export function backupDatabase() {
  ensureDirectories();
  const stamp = new Date().toISOString().slice(0, 10);
  const prefix = config.backupPrefix ?? 'clanbot';
  const target = path.join(BACKUPS_DIR, `${prefix}-${stamp}.sqlite`);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  return target;
}

export function closeDatabase() {
  try {
    db.close();
  } catch {
    // zaten kapali
  }
}
