import { Router, type ErrorRequestHandler } from "express";
import { and, eq } from "drizzle-orm";
import type { Job, JobType } from "bullmq";

import { emailQueue } from "../queue/email.queue.js";
import type { EmailJobData } from "../queue/email.queue.js";
import { redisConnection } from "../queue/redis.js";
import {
  QUEUE_WORKER_HEARTBEATS_KEY,
  QUEUE_WORKER_LAST_SUCCESS_KEY,
  QUEUE_WORKER_HEARTBEAT_TTL_SECONDS,
  workerHeartbeatKey,
  type WorkerHeartbeat,
} from "../queue/monitoring.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireAdmin } from "../middleware/admin.middleware.js";
import { db } from "../db/index.js";
import { emails } from "../db/schema/emails.js";

const router = Router();
const jobStatuses = ["waiting", "active", "delayed", "completed", "failed"] as const;
type MonitorJobStatus = (typeof jobStatuses)[number];

router.use(requireAuth, requireAdmin);

function parsePage(value: unknown, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function validJobId(value: string) {
  return value.length <= 200 && /^[A-Za-z0-9:_-]+$/.test(value);
}

function sanitizeFailureReason(reason: string | undefined) {
  return reason
    ?.replace(/(password|secret|token|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+/gi, "[email redacted]")
    .slice(0, 1000) ?? null;
}

async function serializeJob(job: Job<EmailJobData>) {
  return {
    jobId: job.id ?? "",
    emailId: typeof job.data?.emailId === "string" ? job.data.emailId : null,
    campaignId: typeof job.data?.campaignId === "string" ? job.data.campaignId : null,
    status: await job.getState(),
    timestamp: job.timestamp || null,
    processedOn: job.processedOn || null,
    finishedOn: job.finishedOn || null,
    attemptsMade: job.attemptsMade,
    failureReason: sanitizeFailureReason(job.failedReason),
  };
}

router.get("/stats", async (_req, res) => {
  const counts = await emailQueue.getJobCounts("waiting", "active", "delayed", "completed", "failed");
  const waiting = counts.waiting ?? 0;
  const active = counts.active ?? 0;
  const delayed = counts.delayed ?? 0;
  const completed = counts.completed ?? 0;
  const failed = counts.failed ?? 0;
  const paused = await emailQueue.isPaused() ? await emailQueue.getWaitingCount() : 0;
  res.json({
    success: true,
    data: { waiting, active, delayed, completed, failed, paused, total: waiting + active + delayed + completed + failed + paused },
  });
});

router.get("/health", async (_req, res) => {
  let redisConnected = false;
  let queueAvailable = false;
  try {
    redisConnected = (await redisConnection.ping()) === "PONG";
  } catch {
    // Report unavailable without returning Redis connection information.
  }
  try {
    await Promise.race([
      emailQueue.waitUntilReady(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("queue timeout")), 3_000)),
    ]);
    queueAvailable = true;
  } catch {
    queueAvailable = false;
  }

  let workers: WorkerHeartbeat[] = [];
  let lastSuccessfulJobAt: string | null = null;
  if (redisConnected) {
    const now = Date.now();
    await redisConnection.zremrangebyscore(QUEUE_WORKER_HEARTBEATS_KEY, "-inf", now);
    const workerIds = await redisConnection.zrangebyscore(QUEUE_WORKER_HEARTBEATS_KEY, now, "+inf");
    const heartbeatValues = workerIds.length
      ? await redisConnection.mget(...workerIds.map(workerHeartbeatKey))
      : [];
    workers = heartbeatValues.flatMap((value) => {
      if (!value) return [];
      try {
        const parsed = JSON.parse(value) as WorkerHeartbeat;
        return typeof parsed.workerId === "string" && Number.isInteger(parsed.concurrency) && typeof parsed.lastHeartbeatAt === "string" ? [parsed] : [];
      } catch {
        return [];
      }
    });
    lastSuccessfulJobAt = await redisConnection.get(QUEUE_WORKER_LAST_SUCCESS_KEY);
  }

  res.json({
    success: true,
    data: {
      redisConnected,
      queueAvailable,
      workerStatus: workers.length > 0 ? "healthy" : "unavailable",
      workerCount: workers.length,
      workerConcurrency: workers.reduce((total, worker) => total + worker.concurrency, 0),
      lastSuccessfulJobAt,
      checkedAt: new Date().toISOString(),
      heartbeatTtlSeconds: QUEUE_WORKER_HEARTBEAT_TTL_SECONDS,
    },
  });
});

router.get("/jobs", async (req, res) => {
  const page = parsePage(req.query.page, 1);
  const limit = parsePage(req.query.limit, 20);
  const statusQuery = req.query.status;
  if (page === null || page < 1 || limit === null || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, message: "Invalid pagination parameters" });
    return;
  }
  if (statusQuery !== undefined && (typeof statusQuery !== "string" || (statusQuery !== "all" && !jobStatuses.includes(statusQuery as MonitorJobStatus)))) {
    res.status(400).json({ success: false, message: "Invalid job status filter" });
    return;
  }

  const status = statusQuery as MonitorJobStatus | "all" | undefined;
  const selectedStatus = status && status !== "all" ? status : undefined;
  const statuses: JobType[] = selectedStatus ? [selectedStatus] : [...jobStatuses];
  const counts = await emailQueue.getJobCounts(...statuses);
  const total = selectedStatus
    ? counts[selectedStatus] ?? 0
    : Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0);
  const jobs = await emailQueue.getJobs(statuses, (page - 1) * limit, page * limit - 1, false);
  const data = await Promise.all(jobs.map((job) => serializeJob(job as Job<EmailJobData>)));
  res.json({ success: true, data, page, limit, total });
});

router.get("/jobs/:jobId", async (req, res) => {
  const { jobId } = req.params;
  if (!validJobId(jobId)) {
    res.status(400).json({ success: false, message: "Invalid job ID" });
    return;
  }
  const job = await emailQueue.getJob(jobId);
  if (!job) {
    res.status(404).json({ success: false, message: "Queue job not found" });
    return;
  }
  const details = await serializeJob(job as Job<EmailJobData>);
  res.json({ success: true, data: { ...details, name: job.name, scheduledAt: typeof job.data?.scheduledAt === "string" ? job.data.scheduledAt : null } });
});

router.post("/jobs/:jobId/retry", async (req, res) => {
  const { jobId } = req.params;
  if (!validJobId(jobId)) {
    res.status(400).json({ success: false, message: "Invalid job ID" });
    return;
  }
  const job = await emailQueue.getJob(jobId) as Job<EmailJobData> | undefined;
  if (!job) {
    res.status(404).json({ success: false, message: "Queue job not found" });
    return;
  }
  if (await job.getState() !== "failed") {
    res.status(409).json({ success: false, message: "Only failed jobs can be retried" });
    return;
  }
  const emailId = job.data?.emailId;
  const campaignId = job.data?.campaignId;
  if (typeof emailId !== "string" || typeof campaignId !== "string") {
    res.status(409).json({ success: false, message: "Job does not reference a valid email" });
    return;
  }

  const [email] = await db.select({ id: emails.id, campaignId: emails.campaignId, status: emails.status, error: emails.error })
    .from(emails).where(and(eq(emails.id, emailId), eq(emails.campaignId, campaignId))).limit(1);
  if (!email) {
    res.status(409).json({ success: false, message: "Email record for this job is unavailable" });
    return;
  }
  if (email.status !== "failed") {
    res.status(409).json({ success: false, message: "Email is not in a failed state and cannot be retried" });
    return;
  }

  const [rearmed] = await db.update(emails).set({ status: "scheduled", error: null, updatedAt: new Date() })
    .where(and(eq(emails.id, emailId), eq(emails.status, "failed"))).returning({ id: emails.id });
  if (!rearmed) {
    res.status(409).json({ success: false, message: "Email state changed; refresh and try again" });
    return;
  }
  try {
    await job.retry("failed", { resetAttemptsMade: true, resetAttemptsStarted: true });
  } catch (error) {
    await db.update(emails).set({ status: "failed", error: email.error, updatedAt: new Date() })
      .where(and(eq(emails.id, emailId), eq(emails.status, "scheduled")));
    throw error;
  }
  res.json({ success: true, message: "Failed job queued for retry" });
});

const queueErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error("Queue monitor request failed:", error);
  res.status(500).json({ success: false, message: "Queue monitor request failed" });
};

router.use(queueErrorHandler);

export default router;
