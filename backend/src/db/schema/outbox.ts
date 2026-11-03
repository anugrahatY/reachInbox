import {
  pgTable,
  uuid,
  varchar,
  jsonb,
  timestamp,
  integer,
  index,
} from "drizzle-orm/pg-core";

export const outboxStatusEnumValues = [
  "pending",
  "published",
  "failed",
] as const;

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    eventType: varchar("event_type", {
      length: 100,
    }).notNull(),

    aggregateId: uuid("aggregate_id").notNull(),

    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull(),

    status: varchar("status", {
      length: 20,
    })
      .$type<(typeof outboxStatusEnumValues)[number]>()
      .notNull()
      .default("pending"),

    attempts: integer("attempts")
      .notNull()
      .default(0),

    availableAt: timestamp("available_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    publishedAt: timestamp("published_at", {
      withTimezone: true,
    }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    index("outbox_status_available_idx").on(
      table.status,
      table.availableAt
    ),

    index("outbox_aggregate_id_idx").on(
      table.aggregateId
    ),
  ]
);
