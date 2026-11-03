import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  pgEnum,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { campaigns } from "./campaigns.js";
import { senders } from "./senders.js";

export const emailStatusEnum = pgEnum(
  "email_status",
  [
    "scheduled",
    "processing",
    "sent",
    "failed",
    "uncertain",
  ]
);

export const emails = pgTable(
  "emails",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    campaignId: uuid("campaign_id")
      .references(() => campaigns.id, { onDelete: "cascade" })
      .notNull(),

    senderId: uuid("sender_id")
      .references(() => senders.id)
      .notNull(),

    recipient: varchar("recipient", {
      length: 255,
    }).notNull(),

    subject: varchar("subject", {
      length: 998,
    }).notNull(),

    body: text("body").notNull(),

    scheduledAt: timestamp("scheduled_at", {
      withTimezone: true,
    }).notNull(),

    sentAt: timestamp("sent_at", {
      withTimezone: true,
    }),

    status: emailStatusEnum("status")
      .notNull()
      .default("scheduled"),

    queueJobId: varchar("queue_job_id", {
      length: 255,
    }),

    providerMessageId: varchar("provider_message_id", {
      length: 500,
    }),

    error: text("error"),

    attempts: integer("attempts")
      .notNull()
      .default(0),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("emails_queue_job_id_idx").on(
      table.queueJobId
    ),

    index("emails_campaign_id_idx").on(table.campaignId),

    index("emails_sender_status_idx").on(
      table.senderId,
      table.status
    ),

    index("emails_scheduled_at_idx").on(
      table.scheduledAt
    ),

    index("emails_recipient_idx").on(
      table.recipient
    ),
  ]
);

export type Email = typeof emails.$inferSelect;
export type NewEmail = typeof emails.$inferInsert;
