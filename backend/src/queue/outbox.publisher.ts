import { and, asc, eq, lte } from "drizzle-orm";

import { db } from "../db/index.js";
import { outboxEvents } from "../db/schema/outbox.js";

import { enqueueEmail } from "./email.producer.js";
import type { EmailJobData } from "./email.queue.js";

const BATCH_SIZE = 50;

function isEmailJobData(
  payload: Record<string, unknown>
): payload is Record<string, unknown> & EmailJobData {
  return (
    typeof payload.emailId === "string" &&
    typeof payload.campaignId === "string" &&
    typeof payload.senderId === "string" &&
    typeof payload.scheduledAt === "string" &&
    !Number.isNaN(Date.parse(payload.scheduledAt))
  );
}

export async function publishPendingOutboxEvents() {
  const processedCount = await db.transaction(async (tx) => {
    const pendingEvents = await tx
      .select()
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.status, "pending"),
          lte(outboxEvents.availableAt, new Date())
        )
      )
      .orderBy(asc(outboxEvents.createdAt))
      .limit(BATCH_SIZE)
      .for("update", { skipLocked: true });

    let processed = 0;

    for (const event of pendingEvents) {
      if (
        event.eventType !== "email.send" ||
        !isEmailJobData(event.payload)
      ) {
        await tx
          .update(outboxEvents)
          .set({
            status: "failed",
            attempts: event.attempts + 1,
          })
          .where(eq(outboxEvents.id, event.id));

        processed++;
        continue;
      }

      try {
        await enqueueEmail(event.payload);

        await tx
          .update(outboxEvents)
          .set({
            status: "published",
            publishedAt: new Date(),
            attempts: event.attempts + 1,
          })
          .where(eq(outboxEvents.id, event.id));

        processed++;
      } catch (error) {
        console.error(
          `Failed to publish outbox event ${event.id}:`,
          error
        );

        await tx
          .update(outboxEvents)
          .set({
            attempts: event.attempts + 1,
            availableAt: new Date(Date.now() + 5000),
          })
          .where(eq(outboxEvents.id, event.id));
      }
    }

    return processed;
  });

  return processedCount;
}