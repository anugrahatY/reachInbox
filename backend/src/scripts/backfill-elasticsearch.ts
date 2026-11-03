import { and, asc, eq, gt } from "drizzle-orm";
import { db, closeDatabaseConnection } from "../db/index.js";
import { emails } from "../db/schema/emails.js";
import { campaigns } from "../db/schema/campaigns.js";
import { senders } from "../db/schema/senders.js";
import { initializeEmailIndex, indexEmail, elasticsearch } from "../services/elasticsearch.service.js";

const batchSize = 200;

async function main() {
  await initializeEmailIndex();
  let cursor: string | undefined;
  let indexed = 0;
  let failed = 0;

  for (;;) {
    const rows = await db.select({
      email: emails,
      campaign: campaigns,
      sender: senders,
    }).from(emails)
      .innerJoin(campaigns, eq(emails.campaignId, campaigns.id))
      .innerJoin(senders, eq(emails.senderId, senders.id))
      .where(cursor ? and(eq(emails.status, "sent"), gt(emails.id, cursor)) : eq(emails.status, "sent"))
      .orderBy(asc(emails.id))
      .limit(batchSize);
    if (!rows.length) break;

    const sentRows = rows.filter(({ email }) => email.status === "sent");
    const results = await Promise.allSettled(sentRows.map(({ email, campaign, sender }) => indexEmail({
      emailId: email.id,
      userId: campaign.userId,
      campaignId: campaign.id,
      senderId: sender.id,
      recipient: email.recipient,
      subject: email.subject,
      body: email.body,
      status: email.status,
      scheduledAt: email.scheduledAt.toISOString(),
      sentAt: email.sentAt?.toISOString() ?? null,
      createdAt: email.createdAt.toISOString(),
    })));
    indexed += results.filter((result) => result.status === "fulfilled").length;
    failed += results.filter((result) => result.status === "rejected").length;
    cursor = rows[rows.length - 1]!.email.id;
    console.log(`Backfill progress: ${indexed} indexed, ${failed} failed`);
  }

  if (failed > 0) throw new Error(`${failed} sent emails failed to index`);
  console.log(`Backfill complete: ${indexed} sent emails indexed`);
}

main().catch((error) => {
  console.error("Elasticsearch backfill failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => {
  await Promise.allSettled([closeDatabaseConnection(), elasticsearch.close()]);
});
