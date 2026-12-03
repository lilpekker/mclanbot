/**
 * Ayni hedefe (log kanali, ticket mesaji) giden istekleri siraya sokar.
 * Discord 429'larini discord.js yonetir; bu kuyruk sadece patlama yapmayi
 * ve log kanalinda basliklarin karismasini engeller.
 */
export class SerialQueue {
  constructor(gapMs = 100) {
    this.gapMs = gapMs;
    this.chain = Promise.resolve();
    this.lastRun = 0;
  }

  run(task) {
    const result = this.chain.then(async () => {
      const wait = this.lastRun + this.gapMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        return await task();
      } finally {
        this.lastRun = Date.now();
      }
    });
    this.chain = result.catch(() => undefined);
    return result;
  }
}

const queues = new Map();

export function queueFor(key, gapMs = 100) {
  let queue = queues.get(key);
  if (!queue) {
    queue = new SerialQueue(gapMs);
    queues.set(key, queue);
  }
  return queue;
}
