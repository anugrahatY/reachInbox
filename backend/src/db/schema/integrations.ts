import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  boolean,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { users } from "./users.js";

export const slackIntegrations = pgTable(
  "slack_integrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),

    teamId: varchar("team_id", {
      length: 255,
    }).notNull(),

    teamName: varchar("team_name", {
      length: 255,
    }),

    accessTokenEncrypted: varchar(
      "access_token_encrypted",
      { length: 2000 }
    ).notNull(),

    botUserId: varchar("bot_user_id", {
      length: 255,
    }),

    channelId: varchar("channel_id", {
      length: 255,
    }),

    connected: boolean("connected")
      .notNull()
      .default(true),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("slack_user_team_idx").on(
      table.userId,
      table.teamId
    ),
  ]
);
