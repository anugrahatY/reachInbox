import dotenv from "dotenv";
import { Worker, Job } from "bullmq";
import { and, eq } from "drizzle-orm";

import {
  db,
  closeDatabaseConnection,
} from "../db/index.js";

import { emails } from "../db/schema/emails.js";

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

async function processEmail(job: Job<EmailJobData>) {
  const { emailId } = job.data;

  console.log(`Processing email: ${emailId}`);

  // Only one worker can transition this email from scheduled
  // to processing successfully.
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
      `Skipping ${emailId}: email is not scheduled`
    );

    return;
  }

  try {
    const result = await sendEmail(
      email.recipient,
      email.subject,
      email.body
    );

    await db
      .update(emails)
      .set({
        status: "sent",
        sentAt: new Date(),
        providerMessageId: result.messageId,
        error: null,
        attempts: job.attemptsMade + 1,
        updatedAt: new Date(),
      })
      .where(eq(emails.id, emailId));

    console.log(`Email sent successfully: ${emailId}`);

    if (result.previewUrl) {
      console.log(`Ethereal preview: ${result.previewUrl}`);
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
  if (shuttingDown) return;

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
    console.error("Worker shutdown error:", error);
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
  console.error("Worker startup failed:", error);
  process.exit(1);
});