import { config } from './config.ts';
import { initDb } from './db.ts';
import { seed } from './seed.ts';
import { createApp } from './app.ts';
import { sendReminders } from './reminders.ts';
import { processOutbox } from './mail.ts';

try {
  await initDb();
} catch (e: any) {
  console.error(`\nCannot connect to MySQL at ${config.db.host}:${config.db.port} (${e.code ?? e.message}).`);
  console.error('Start WAMP (or your MySQL service) and check the settings in .env.\n');
  process.exit(1);
}
await seed();
const background = (job: () => Promise<unknown>, everyMs: number) => {
  const run = () => job().catch((e) => console.error(e.message));
  run();
  setInterval(run, everyMs);
};
background(sendReminders, 60 * 60_000);
background(processOutbox, 15_000);
createApp().listen(config.port, config.host, () => {
  console.log(`EPES & ERMS is running at ${config.appUrl}`);
  if (config.demoData && !/\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(config.appUrl))
    console.warn('WARNING: DEMO_DATA is on. Demo accounts share a published password. Do not use this setup for real data.');
});
