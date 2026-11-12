
import "../config/env.js";
import { validateEnvironment } from "../config/validate-environment.js";
import { hostname } from "node:os";
import { Worker, Job, DelayedError } from "bullmq";
import { and, eq } from "drizzle-orm";

import {
  db,
  closeDatabaseConnection,
} from "../db/index.js";

import { emails } from "../db/schema/emails.js";
import { campaigns } from "../db/schema/campaigns.js";
import { senders } from "../db/schema/senders.js";
import { outboxEvents } from "../db/schema/outbox.js";

import {
  EMAIL_QUEUE_NAME,
  EmailJobData,
  emailQueue,
} from "../queue/email.queue.js";
import {
  QUEUE_MONITOR_INTERVAL_MS,
  QUEUE_WORKER_HEARTBEATS_KEY,
  QUEUE_WORKER_HEARTBEAT_TTL_SECONDS,
  QUEUE_WORKER_LAST_SUCCESS_KEY,
  workerHeartbeatKey,
} from "../queue/monitoring.js";

import {
  redisConnection,
  closeRedisConnection,
} from "../queue/redis.js";

import {
  sendEmail,
} from "../services/email.service.js";

import {
  reserveSendSlot,
} from "../services/rate-limiter.service.js";

import {
  notifySlackRateLimit,
} from "../services/slack.service.js";

import {
  startOutboxPublisher,
  stopOutboxPublisher,
} from "../queue/outbox.runner.js";

const concurrency = Number(
  process.env.WORKER_CONCURRENCY ?? 5
);
const configuredGlobalLimit = process.env.GLOBAL_HOURLY_LIMIT;
const globalHourlyLimit = configuredGlobalLimit === undefined || configuredGlobalLimit === ""
  ? null
  : Number(configuredGlobalLimit);

if (!Number.isInteger(concurrency) || concurrency < 1) {
  throw new Error("WORKER_CONCURRENCY must be a positive integer");
}
if (globalHourlyLimit !== null && (!Number.isInteger(globalHourlyLimit) || globalHourlyLimit < 1)) {
  throw new Error("GLOBAL_HOURLY_LIMIT must be a positive integer when configured");
}

async function processEmail(
  job: Job<EmailJobData>,
  token?: string
) {
  const { emailId } = job.data;

  console.log(`Processing email: ${emailId}`);

  const [record] = await db
    .select({
      email: emails,
      campaign: campaigns,
      sender: senders,
    })
    .from(emails)
    .innerJoin(
      campaigns,
      eq(emails.campaignId, campaigns.id)
    )
    .innerJoin(
      senders,
      eq(emails.senderId, senders.id)
    )
    .where(eq(emails.id, emailId))
    .limit(1);

  if (!record) {
    console.log(`Skipping ${emailId}: email not found`);
    return;
  }

  const attemptsLimit = job.opts.attempts ?? 1;
  const requeuedFailedJob = record.email.status === "failed" && job.attemptsMade >= attemptsLimit;
  if (record.email.status !== "scheduled" && !requeuedFailedJob) {
    console.log(
      `Skipping ${emailId}: current status is ${record.email.status}`
    );
    return;
  }

  if (requeuedFailedJob) {
    const [rearmed] = await db.update(emails).set({ status: "scheduled", error: null, updatedAt: new Date() })
      .where(and(eq(emails.id, emailId), eq(emails.status, "failed"))).returning({ id: emails.id });
    if (!rearmed) return;
  }

  if (!record.sender.isActive) {
    await db
      .update(emails)
      .set({
        status: "failed",
        error: "Sender is inactive",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(emails.id, emailId),
          eq(emails.status, "scheduled")
        )
      );

    await db.update(campaigns)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(campaigns.id, record.campaign.id));

    return;
  }

  const minDelaySeconds = Math.max(
    record.campaign.delaySeconds,
    record.sender.minDelaySeconds
  );

  const reservation = await reserveSendSlot(
    record.sender.id,
    record.campaign.id,
    emailId,
    record.sender.hourlyLimit,
    record.campaign.hourlyLimit,
    globalHourlyLimit,
    minDelaySeconds
  );

  if (!reservation.allowed) {
    if (!token) {
      throw new Error(
        "BullMQ lock token is missing; cannot delay job"
      );
    }

    if (reservation.reason === "hourly_limit") {
      await notifySlackRateLimit({
        userId: record.campaign.userId,
        senderId: record.sender.id,
        senderEmail: record.sender.email,
        hourlyLimit: Math.min(record.sender.hourlyLimit, record.campaign.hourlyLimit, globalHourlyLimit ?? Number.MAX_SAFE_INTEGER),
      }).catch((error) => {
        console.error(
          "Unable to send Slack notification:",
          error instanceof Error ? error.message : error
        );
      });
    }

    const retryAfterMs = Math.max(
      1000,
      Math.ceil(reservation.retryAfterMs)
    );

    console.log(
      `Rescheduling ${emailId} in ${retryAfterMs}ms. Reason: ${reservation.reason}`
    );

    await job.moveToDelayed(
      Date.now() + retryAfterMs,
      token
    );

    throw new DelayedError();
  }

  const [email] = await db
    .update(emails)
    .set({
      status: "processing",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(emails.id, emailId),
        eq(emails.status, "scheduled")
      )
    )
    .returning();

  if (!email) {
    console.log(
      `Skipping ${emailId}: another worker changed its status`
    );

    return;
  }
  await db.update(campaigns)
    .set({ status: "processing", updatedAt: new Date() })
    .where(eq(campaigns.id, record.campaign.id));

  try {
    const result = await sendEmail(
      record.sender,
      email.recipient,
      email.subject,
      email.body
    );

    const sentAt = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(emails)
        .set({
          status: "sent",
          sentAt,
          providerMessageId: result.messageId,
          error: null,
          attempts: job.attemptsMade + 1,
          updatedAt: sentAt,
        })
        .where(and(eq(emails.id, emailId), eq(emails.status, "processing")));

      await tx.insert(outboxEvents).values({
        eventType: "email.index",
        aggregateId: emailId,
        payload: {
          emailId: email.id,
          userId: record.campaign.userId,
          campaignId: record.campaign.id,
          senderId: record.sender.id,
          recipient: email.recipient,
          subject: email.subject,
          body: email.body,
          status: "sent",
          scheduledAt: email.scheduledAt.toISOString(),
          sentAt: sentAt.toISOString(),
          createdAt: email.createdAt.toISOString(),
        },
        status: "pending",
      });

      const unfinished = await tx.$count(emails, and(
        eq(emails.campaignId, record.campaign.id),
        // Sent and terminally failed messages no longer keep a campaign active.
        // Processing messages remain unfinished while another worker delivers them.
        eq(emails.status, "scheduled")
      ));
      const processing = await tx.$count(emails, and(
        eq(emails.campaignId, record.campaign.id),
        eq(emails.status, "processing")
      ));
      if (unfinished === 0 && processing === 0) {
        const failed = await tx.$count(emails, and(
          eq(emails.campaignId, record.campaign.id),
          eq(emails.status, "failed")
        ));
        await tx.update(campaigns).set({
          status: failed > 0 ? "failed" : "completed",
          updatedAt: sentAt,
        }).where(eq(campaigns.id, record.campaign.id));
      }
    });

    console.log(
      `Email sent successfully: ${emailId}`
    );

    if (result.previewUrl) {
      console.log(
        `Ethereal preview: ${result.previewUrl}`
      );
    }

    return result;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    const maxAttempts = job.opts.attempts ?? 1;

    const isFinalAttempt =
      job.attemptsMade + 1 >= maxAttempts;

    await db
      .update(emails)
      .set({
        status: isFinalAttempt ? "failed" : "scheduled",
        error: message,
        attempts: job.attemptsMade + 1,
        updatedAt: new Date(),
      })
      .where(eq(emails.id, emailId));

    if (isFinalAttempt) {
      const unfinished = await db.$count(emails, and(
        eq(emails.campaignId, record.campaign.id),
        eq(emails.status, "scheduled")
      ));
      const processing = await db.$count(emails, and(
        eq(emails.campaignId, record.campaign.id),
        eq(emails.status, "processing")
      ));
      if (unfinished === 0 && processing === 0) {
        await db.update(campaigns).set({ status: "failed", updatedAt: new Date() })
          .where(eq(campaigns.id, record.campaign.id));
      }
    }

    console.error(
      `Email delivery failed: ${emailId}`,
      message
    );

    throw error;
  }
}

const worker = new Worker<EmailJobData>(
  EMAIL_QUEUE_NAME,
  processEmail,
  {
    connection: redisConnection,
    concurrency,
    autorun: false,
  }
);

worker.on("ready", () => {
  console.log(
    `Email worker ready. Concurrency: ${concurrency}`
  );
  void publishWorkerHeartbeat();
  if (!heartbeatTimer) heartbeatTimer = setInterval(() => void publishWorkerHeartbeat(), QUEUE_MONITOR_INTERVAL_MS);
});

worker.on("completed", (job) => {
  console.log(`Job completed: ${job.id}`);
  void redisConnection.set(QUEUE_WORKER_LAST_SUCCESS_KEY, new Date().toISOString()).catch((error) => {
    console.error("Unable to update worker success heartbeat:", error instanceof Error ? error.message : "unknown error");
  });
});

worker.on("failed", (job, error) => {
  console.error(
    `Job failed: ${job?.id}`,
    error.message
  );
});

worker.on("error", (error) => {
  console.error("Worker error:", error);
});

let shuttingDown = false;
const workerId = `${hostname()}:${process.pid}`;
let heartbeatTimer: NodeJS.Timeout | null = null;

async function publishWorkerHeartbeat() {
  if (!worker.isRunning() || redisConnection.status !== "ready") return;
  const now = Date.now();
  const heartbeat = {
    workerId,
    concurrency,
    lastHeartbeatAt: new Date(now).toISOString(),
  };
  try {
    await redisConnection.multi()
      .zadd(QUEUE_WORKER_HEARTBEATS_KEY, now + QUEUE_WORKER_HEARTBEAT_TTL_SECONDS * 1000, workerId)
      .set(workerHeartbeatKey(workerId), JSON.stringify(heartbeat), "EX", QUEUE_WORKER_HEARTBEAT_TTL_SECONDS)
      .zremrangebyscore(QUEUE_WORKER_HEARTBEATS_KEY, "-inf", now)
      .exec();
  } catch (error) {
    console.error("Unable to update worker heartbeat:", error instanceof Error ? error.message : "unknown error");
  }
}

async function shutdown() {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log("Shutting down email worker...");

  try {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    await redisConnection.multi()
      .zrem(QUEUE_WORKER_HEARTBEATS_KEY, workerId)
      .del(workerHeartbeatKey(workerId))
      .exec();
    await stopOutboxPublisher();
    await worker.close();
    await emailQueue.close();
    await closeRedisConnection();
    await closeDatabaseConnection();

    console.log("Worker shutdown complete");
    process.exit(0);
  } catch (error) {
    console.error(
      "Worker shutdown error:",
      error
    );

    process.exit(1);
  }
}

process.on("SIGTERM", () => {
  void shutdown();
});

process.on("SIGINT", () => {
  void shutdown();
});

async function start() {
  validateEnvironment("worker");
  void worker.run();

  void startOutboxPublisher();

  console.log("Email worker started");
}

start().catch((error) => {
  console.error(
    "Worker startup failed:",
    error
  );

  process.exit(1);
});
