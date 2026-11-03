import { WebClient } from "@slack/web-api";
import { redisConnection } from "../queue/redis.js";
import { db } from "../db/index.js";
import { slackIntegrations } from "../db/schema/integrations.js";
import { eq, and } from "drizzle-orm";
import { decryptSlackToken } from "./slack-crypto.service.js";

interface RateLimitNotification {
  userId: string;
  senderId: string;
  senderEmail: string;
  hourlyLimit: number;
}

export async function notifySlackRateLimit(
  data: RateLimitNotification
): Promise<void> {
  const [integration] = await db
    .select()
    .from(slackIntegrations)
    .where(
      and(
        eq(slackIntegrations.userId, data.userId),
        eq(slackIntegrations.connected, true)
      )
    )
    .limit(1);

  if (!integration || !integration.channelId) {
    return;
  }

  const now = new Date();
  const hourWindow = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}`;

  const dedupeKey = `slack:rate-limit:${data.senderId}:${hourWindow}`;

  const reserved = await redisConnection.set(
    dedupeKey,
    "1",
    "EX",
    7200,
    "NX"
  );

  if (reserved !== "OK") {
    return;
  }

  try {
    const client = new WebClient(
      decryptSlackToken(integration.accessTokenEncrypted)
    );

    await client.chat.postMessage({
      channel: integration.channelId,
      text: `Email sending rate limit reached for ${data.senderEmail}. Hourly limit: ${data.hourlyLimit}. Remaining emails will be rescheduled automatically.`,
    });
  } catch (error) {
    await redisConnection.del(dedupeKey);

    console.error(
      "Slack rate-limit notification failed:",
      error instanceof Error ? error.message : error
    );
  }
}