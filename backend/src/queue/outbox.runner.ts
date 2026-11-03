import { publishPendingOutboxEvents } from "./outbox.publisher.js";

let running = false;
let runnerPromise: Promise<void> | null = null;

const POLL_INTERVAL_MS = 1000;

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function runLoop() {
  while (running) {
    try {
      const count = await publishPendingOutboxEvents();

      if (count > 0) {
        console.log(`Outbox processed ${count} events`);
      }
    } catch (error) {
      console.error("Outbox publisher error:", error);
    }

    if (running) {
      await sleep(POLL_INTERVAL_MS);
    }
  }
}

export function startOutboxPublisher() {
  if (runnerPromise) {
    return runnerPromise;
  }

  running = true;

  runnerPromise = runLoop().finally(() => {
    runnerPromise = null;
  });

  return runnerPromise;
}

export async function stopOutboxPublisher() {
  running = false;

  if (runnerPromise) {
    await runnerPromise;
  }
}