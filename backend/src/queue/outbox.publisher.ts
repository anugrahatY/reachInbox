import { and, asc, eq, lte } from "drizzle-orm";

import { db } from "../db/index.js";
import { outboxEvents } from "../db/schema/outbox.js";

import { enqueueEmail } from "./email.producer.js";
import type { EmailJobData } from "./email.queue.js";
import { indexEmail, type EmailSearchDocument } from "../services/elasticsearch.service.js";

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

function isSearchDocument(payload: Record<string, unknown>): payload is Record<string, unknown> & EmailSearchDocument {
  return typeof payload.emailId === "string" &&
    typeof payload.userId === "string" &&
    typeof payload.campaignId === "string" &&
    typeof payload.senderId === "string" &&
    typeof payload.recipient === "string" &&
    typeof payload.subject === "string" &&
    typeof payload.body === "string" &&
    typeof payload.status === "string" &&
    typeof payload.scheduledAt === "string" &&
    (typeof payload.sentAt === "string" || payload.sentAt === null) &&
    typeof payload.createdAt === "string";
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
      if (event.eventType === "email.index" && isSearchDocument(event.payload)) {
        try {
          await indexEmail(event.payload);
          await tx.update(outboxEvents).set({
            status: "published",
            publishedAt: new Date(),
            attempts: event.attempts + 1,
          }).where(eq(outboxEvents.id, event.id));
          processed++;
        } catch (error) {
          console.error(`Failed to index email for outbox event ${event.id}:`, error);
          await tx.update(outboxEvents).set({
            attempts: event.attempts + 1,
            availableAt: new Date(Date.now() + Math.min(300000, 5000 * (event.attempts + 1))),
          }).where(eq(outboxEvents.id, event.id));
        }
        continue;
      }

      if (event.eventType !== "email.send" || !isEmailJobData(event.payload)) {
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
