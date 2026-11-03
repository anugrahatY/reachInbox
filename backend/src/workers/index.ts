
import dotenv from "dotenv";
import { Worker, Job, DelayedError } from "bullmq";
import { and, eq } from "drizzle-orm";

import {
  db,
  closeDatabaseConnection,
} from "../db/index.js";

import { emails } from "../db/schema/emails.js";
import { campaigns } from "../db/schema/campaigns.js";
import { senders } from "../db/schema/senders.js";

import {
  EMAIL_QUEUE_NAME,
  EmailJobData,
  emailQueue,
} from "../queue/email.queue.js";

import {
  redisConnection,
  closeRedisConnection,
} from "../queue/redis.js";

import {
  sendEmail,
  verifySMTPConnection,
} from "../services/email.service.js";

import {
  reserveSendSlot,
} from "../services/rate-limiter.service.js";

import {
  notifySlackRateLimit,
} from "../services/slack.service.js";

import {
  indexEmail,
} from "../services/elasticsearch.service.js";

import {
  startOutboxPublisher,
  stopOutboxPublisher,
} from "../queue/outbox.runner.js";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

const concurrency = Number(
  process.env.WORKER_CONCURRENCY ?? 5
);

if (!Number.isInteger(concurrency) || concurrency < 1) {
  throw new Error("WORKER_CONCURRENCY must be a positive integer");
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

  if (record.email.status !== "scheduled") {
    console.log(
      `Skipping ${emailId}: current status is ${record.email.status}`
    );
    return;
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

    return;
  }

  const hourlyLimit = Math.min(
    record.campaign.hourlyLimit,
    record.sender.hourlyLimit
  );

  const minDelaySeconds = Math.max(
    record.campaign.delaySeconds,
    record.sender.minDelaySeconds
  );

  const reservation = await reserveSendSlot(
    record.sender.id,
    emailId,
    hourlyLimit,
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
        hourlyLimit,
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

  try {
    const result = await sendEmail(
      email.recipient,
      email.subject,
      email.body
    );

    const sentAt = new Date();

    await db
      .update(emails)
      .set({
        status: "sent",
        sentAt,
        providerMessageId: result.messageId,
        error: null,
        attempts: job.attemptsMade + 1,
        updatedAt: sentAt,
      })
      .where(eq(emails.id, emailId));

    console.log(
      `Email sent successfully: ${emailId}`
    );

    if (result.previewUrl) {
      console.log(
        `Ethereal preview: ${result.previewUrl}`
      );
    }

    try {
      await indexEmail({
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
      });

      console.log(
        `Email indexed successfully: ${emailId}`
      );
    } catch (error) {
      console.error(
        `Elasticsearch indexing failed for ${emailId}:`,
        error instanceof Error ? error.message : error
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
});

worker.on("completed", (job) => {
  console.log(`Job completed: ${job.id}`);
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

async function shutdown() {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log("Shutting down email worker...");

  try {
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
  await verifySMTPConnection();

  console.log("SMTP connection verified");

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
