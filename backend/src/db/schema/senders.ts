import {
  pgTable,
  uuid,
  varchar,
  integer,
  timestamp,
  boolean,
  index,
} from "drizzle-orm/pg-core";

import { users } from "./users.js";

export const senders = pgTable(
  "senders",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),

    email: varchar("email", {
      length: 255,
    }).notNull(),

    name: varchar("name", {
      length: 255,
    }),

    smtpHost: varchar("smtp_host", {
      length: 255,
    }).notNull(),

    smtpPort: integer("smtp_port").notNull(),

    smtpUsername: varchar("smtp_username", {
      length: 255,
    }).notNull(),

    smtpPasswordEncrypted: varchar(
      "smtp_password_encrypted",
      { length: 2000 }
    ).notNull(),

    hourlyLimit: integer("hourly_limit")
      .notNull()
      .default(100),

    minDelaySeconds: integer("min_delay_seconds")
      .notNull()
      .default(2),

    isActive: boolean("is_active")
      .notNull()
      .default(true),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    index("senders_user_id_idx").on(table.userId),
    index("senders_active_idx").on(table.isActive),
  ]
);

export type Sender = typeof senders.$inferSelect;
export type NewSender = typeof senders.$inferInsert;
