import { outboxEvents } from "../db/schema/outbox.js";
import type { EmailJobData } from "../queue/email.queue.js";

export async function createEmailOutboxEvents(
  tx: any,
  emailJobs: EmailJobData[]
) {
  if (emailJobs.length === 0) {
    return;
  }

  await tx.insert(outboxEvents).values(
    emailJobs.map((job) => ({
      eventType: "email.send",
      aggregateId: job.emailId,
      payload: job,
      status: "pending" as const,
      availableAt: new Date(),
    }))
  );
}