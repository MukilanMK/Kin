import cron from 'node-cron';
import { refreshRates } from '../services/exchangeRateService.js';
import { runBillCron } from '../services/billCronService.js';
import { runChoreRotationCron, runTaskRemindersCron } from '../services/taskCronService.js';
import { runCommunicationCron } from '../services/communicationCronService.js';
import { runHouseMgmtCron } from '../services/houseMgmtCronService.js';

const runningJobs = new Set();
const scheduledTasks = [];
const registeredJobs = new Map();

/**
 * Wrap a cron handler so it cannot overlap with itself or crash the Node process.
 */
export function createSafeJob(name, fn) {
  return async () => {
    if (runningJobs.has(name)) {
      return { skipped: true, reason: 'already_running' };
    }
    runningJobs.add(name);
    try {
      const result = await fn();
      return { ok: true, result };
    } catch (err) {
      console.error(`[cron:${name}] error:`, err);
      return { ok: false, error: err.message };
    } finally {
      runningJobs.delete(name);
    }
  };
}

/**
 * Register a recurring job by name. Feature phases register their
 * time-based reminder/generation jobs here.
 */
export function registerCronJob(name, expression, fn) {
  const safeFn = createSafeJob(name, fn);
  registeredJobs.set(name, { expression, run: safeFn });

  if (process.env.CRON_ENABLED === 'false' || process.env.NODE_ENV === 'test') {
    return null;
  }

  const task = cron.schedule(expression, safeFn);
  scheduledTasks.push(task);
  return task;
}

export async function runCronJobNow(name) {
  const job = registeredJobs.get(name);
  if (!job) throw new Error(`Unknown cron job: ${name}`);
  return job.run();
}

export function startCronRunner() {
  if (registeredJobs.has('fx-refresh')) return;

  // Daily FX rate refresh at 02:00 server time
  registerCronJob('fx-refresh', '0 2 * * *', refreshRates);

  // Recurring bills generation + 3d/1d due reminders
  registerCronJob('reminder:bills', '0 * * * *', () => runBillCron());

  // Auto-rotating chore assignment + task due_soon/overdue reminders
  registerCronJob('reminder:chores', '0 * * * *', () => runChoreRotationCron());
  registerCronJob('reminder:tasks', '*/30 * * * *', () => runTaskRemindersCron());

  // Event soon & poll deadline reminders
  registerCronJob('reminder:communication', '0 * * * *', () => runCommunicationCron());

  // Warranty expiry & recurring service reminders
  registerCronJob('reminder:houseMgmt', '0 9 * * *', () => runHouseMgmtCron());

  // Reminder tick every 15 minutes (sub-jobs added in Phases 2–5)
  registerCronJob('reminders-tick', '*/15 * * * *', async () => {
    const results = {};
    for (const [name, job] of registeredJobs.entries()) {
      if (name.startsWith('reminder:')) {
        results[name] = await job.run();
      }
    }
    return results;
  });
}

export function stopCronRunner() {
  while (scheduledTasks.length > 0) {
    const task = scheduledTasks.pop();
    try {
      task.stop();
    } catch {
      // ignore
    }
  }
}
