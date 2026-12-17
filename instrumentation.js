export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.QUEUE_AUTORUN !== '0') {
    const { startScheduler } = await import('./lib/queue.mjs');
    startScheduler();
  }
}
