
import { Router, Request, Response } from "express";
import { searchEmails } from "../services/elasticsearch.service.js";
import { requireAuth, authenticatedUserId } from "../middleware/auth.middleware.js";
import { db } from "../db/index.js";
import { and, eq, inArray } from "drizzle-orm";
import { emails } from "../db/schema/emails.js";
import { campaigns } from "../db/schema/campaigns.js";
import { senders } from "../db/schema/senders.js";

const router = Router();
router.use(requireAuth);

router.get("/emails", async (req: Request, res: Response) => {
  try {
    const userId = authenticatedUserId(res);

    const query = String(req.query.q ?? "").trim();
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    if (!query || query.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Search query q must contain 1 to 2,000 characters",
      });
    }

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters",
      });
    }

    const result = await searchEmails(
      userId,
      query,
      page,
      limit
    );

    const ids = result.results.flatMap((document) => document?.emailId ? [document.emailId] : []);
    const records = ids.length ? await db.select({
      id: emails.id,
      campaignId: emails.campaignId,
      campaignName: campaigns.name,
      senderEmail: senders.email,
      recipient: emails.recipient,
      subject: emails.subject,
      scheduledAt: emails.scheduledAt,
      sentAt: emails.sentAt,
      status: emails.status,
      error: emails.error,
    }).from(emails)
      .innerJoin(campaigns, and(eq(emails.campaignId, campaigns.id), eq(campaigns.userId, userId)))
      .innerJoin(senders, eq(emails.senderId, senders.id))
      .where(inArray(emails.id, ids)) : [];
    const byId = new Map(records.map((record) => [record.id, record]));
    return res.json({
      success: true,
      data: { ...result, results: ids.flatMap((id) => byId.has(id) ? [byId.get(id)] : []) },
    });
  } catch (error) {
    console.error("Email search failed:", error);

    return res.status(500).json({
      success: false,
      message: "Email search failed",
    });
  }
});

export default router;
