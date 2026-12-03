import { backupDatabase } from '../db/index.js';

const target = backupDatabase();
console.log(`[backup] yedek alindi: ${target}`);
