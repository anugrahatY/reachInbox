import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  timestamp,
  pgEnum,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

import { users } from "./users.js";
import { senders } from "./senders.js";

export const campaignStatusEnum = pgEnum(
  "campaign_status",
  ["draft", "scheduled", "processing", "completed", "failed"]
);

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),

    senderId: uuid("sender_id")
      .references(() => senders.id)
      .notNull(),

    name: varchar("name", {
      length: 255,
    }),

    subject: varchar("subject", {
      length: 998,
    }).notNull(),

    body: text("body").notNull(),

    startTime: timestamp("start_time", {
      withTimezone: true,
    }).notNull(),

    delaySeconds: integer("delay_seconds")
      .notNull()
      .default(2),

    hourlyLimit: integer("hourly_limit")
      .notNull()
      .default(100),

    status: campaignStatusEnum("status")
      .notNull()
      .default("draft"),

    idempotencyKey: varchar("idempotency_key", {
      length: 255,
    }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    index("campaigns_user_id_idx").on(table.userId),
    index("campaigns_sender_id_idx").on(table.senderId),
    index("campaigns_status_idx").on(table.status),

    uniqueIndex("campaigns_user_idempotency_idx").on(
      table.userId,
      table.idempotencyKey
    ),
  ]
);

export type Campaign = typeof campaigns.$inferSelect;
export type NewCampaign = typeof campaigns.$inferInsert;
