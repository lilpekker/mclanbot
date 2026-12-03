import { moduleLogger } from './logger.js';

const log = moduleLogger('scheduler');

const handles = [];

export function registerTask(task) {
  const tick = async () => {
    try {
      await task.run();
    } catch (error) {
      log.error({ err: error, task: task.name }, 'zamanlanmis gorev basarisiz');
    }
  };

  const timer = setInterval(tick, task.intervalMs);
  timer.unref?.();
  handles.push({ name: task.name, timer });

  if (task.immediate) {
    void tick();
  }
  log.debug({ task: task.name, intervalMs: task.intervalMs }, 'gorev kaydedildi');
}

export function stopAllTasks() {
  for (const handle of handles) clearInterval(handle.timer);
  handles.length = 0;
}
