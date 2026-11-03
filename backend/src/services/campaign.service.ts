import { and, eq } from "drizzle-orm";

import { db } from "../db/index.js";
import { campaigns } from "../db/schema/campaigns.js";
import { emails } from "../db/schema/emails.js";
import { senders } from "../db/schema/senders.js";
import { users } from "../db/schema/users.js";

import { createEmailOutboxEvents } from "./outbox.service.js";
import type { CreateCampaignInput } from "../utils/campaign.validation.js";

export async function createCampaign(
  userId: string,
  input: CreateCampaignInput
) {
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user) {
        throw new Error("USER_NOT_FOUND");
      }

      const [sender] = await tx
        .select()
        .from(senders)
        .where(
          and(
            eq(senders.id, input.senderId),
            eq(senders.userId, userId),
            eq(senders.isActive, true)
          )
        )
        .limit(1);

      if (!sender) {
        throw new Error("SENDER_NOT_FOUND");
      }

      const [existingCampaign] = await tx
        .select()
        .from(campaigns)
        .where(
          and(
            eq(campaigns.userId, userId),
            eq(campaigns.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);

      if (existingCampaign) {
        const existingEmails = await tx
          .select({ id: emails.id })
          .from(emails)
          .where(eq(emails.campaignId, existingCampaign.id));

        return {
          campaign: existingCampaign,
          emailCount: existingEmails.length,
          duplicate: true,
        };
      }

      const effectiveDelaySeconds = Math.max(
        input.delaySeconds,
        sender.minDelaySeconds
      );

      const effectiveHourlyLimit = Math.min(
        input.hourlyLimit,
        sender.hourlyLimit
      );

      const [campaign] = await tx
        .insert(campaigns)
        .values({
          userId,
          senderId: sender.id,
          name: input.name ?? null,
          subject: input.subject,
          body: input.body,
          startTime: input.startTime,
          delaySeconds: effectiveDelaySeconds,
          hourlyLimit: effectiveHourlyLimit,
          status: "scheduled",
          idempotencyKey: input.idempotencyKey,
        })
        .returning();

      const normalizedRecipients = input.recipients.map(
        (recipient) => recipient.trim().toLowerCase()
      );

      const emailRows = normalizedRecipients.map(
        (recipient, index) => ({
          campaignId: campaign.id,
          senderId: sender.id,
          recipient,
          subject: input.subject,
          body: input.body,
          scheduledAt: new Date(
            input.startTime.getTime() +
              index * effectiveDelaySeconds * 1000
          ),
          status: "scheduled" as const,
        })
      );

      const insertedEmails = await tx
        .insert(emails)
        .values(emailRows)
        .returning({
          id: emails.id,
          campaignId: emails.campaignId,
          senderId: emails.senderId,
          scheduledAt: emails.scheduledAt,
        });

      const emailJobs = insertedEmails.map((email) => ({
        emailId: email.id,
        campaignId: email.campaignId,
        senderId: email.senderId,
        scheduledAt: email.scheduledAt.toISOString(),
      }));

      await createEmailOutboxEvents(tx, emailJobs);

      return {
        campaign,
        emailCount: insertedEmails.length,
        duplicate: false,
      };
    });
  } catch (error) {
    const postgresError = error as {
      code?: string;
      constraint?: string;
    };

    if (
      postgresError.code === "23505" &&
      postgresError.constraint ===
        "campaigns_user_idempotency_idx"
    ) {
      const [existingCampaign] = await db
        .select()
        .from(campaigns)
        .where(
          and(
            eq(campaigns.userId, userId),
            eq(campaigns.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);

      if (existingCampaign) {
        const existingEmails = await db
          .select({ id: emails.id })
          .from(emails)
          .where(eq(emails.campaignId, existingCampaign.id));

        return {
          campaign: existingCampaign,
          emailCount: existingEmails.length,
          duplicate: true,
        };
      }
    }

    throw error;
  }
}