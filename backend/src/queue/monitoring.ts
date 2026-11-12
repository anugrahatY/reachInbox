export const QUEUE_MONITOR_INTERVAL_MS = 5_000;
export const QUEUE_WORKER_HEARTBEAT_TTL_SECONDS = 15;
export const QUEUE_WORKER_HEARTBEATS_KEY = "reachinbox:email-worker:heartbeats";
export const QUEUE_WORKER_LAST_SUCCESS_KEY = "reachinbox:email-worker:last-success";

export function workerHeartbeatKey(workerId: string) {
  return `reachinbox:email-worker:heartbeat:${workerId}`;
}

export type WorkerHeartbeat = {
  workerId: string;
  concurrency: number;
  lastHeartbeatAt: string;
};
