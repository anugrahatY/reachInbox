import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { campaigns } from "../db/schema/campaigns.js";
import { emails } from "../db/schema/emails.js";
import { senders } from "../db/schema/senders.js";
import { requireAuth, authenticatedUserId } from "../middleware/auth.middleware.js";
import { createSenderSchema } from "../utils/sender.validation.js";
import { encryptSmtpPassword } from "../services/smtp-crypto.service.js";

const router = Router();
router.use(requireAuth);

router.get("/me", (_req, res) => {
  res.json({ success: true, user: res.locals.authUser });
});

router.get("/senders", async (_req, res) => {
  const rows = await db.select({
    id: senders.id,
    email: senders.email,
    name: senders.name,
    hourlyLimit: senders.hourlyLimit,
    minDelaySeconds: senders.minDelaySeconds,
    isActive: senders.isActive,
  }).from(senders)
    .where(eq(senders.userId, authenticatedUserId(res)))
    .orderBy(desc(senders.createdAt));
  res.json({ success: true, data: rows });
});

router.post("/senders", async (req, res) => {
  const parsed = createSenderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid sender configuration", errors: parsed.error.flatten() });
    return;
  }
  try {
    const input = parsed.data;
    const [sender] = await db.insert(senders).values({
      userId: authenticatedUserId(res),
      email: input.email,
      name: input.name ?? null,
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      smtpUsername: input.smtpUsername,
      smtpPasswordEncrypted: encryptSmtpPassword(input.smtpPassword),
      hourlyLimit: input.hourlyLimit,
      minDelaySeconds: input.minDelaySeconds,
    }).returning({
      id: senders.id,
      email: senders.email,
      name: senders.name,
      hourlyLimit: senders.hourlyLimit,
      minDelaySeconds: senders.minDelaySeconds,
      isActive: senders.isActive,
    });
    res.status(201).json({ success: true, data: sender });
  } catch (error) {
    console.error("Sender creation failed:", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ success: false, message: "Sender could not be created" });
  }
});

router.get("/campaigns", async (_req, res) => {
  const rows = await db.select({
    campaign: {
      id: campaigns.id,
      name: campaigns.name,
      subject: campaigns.subject,
      status: campaigns.status,
      startTime: campaigns.startTime,
      createdAt: campaigns.createdAt,
    },
    senderEmail: senders.email,
    totalEmails: db.$count(emails, eq(emails.campaignId, campaigns.id)),
  }).from(campaigns)
    .innerJoin(senders, eq(campaigns.senderId, senders.id))
    .where(eq(campaigns.userId, authenticatedUserId(res)))
    .orderBy(desc(campaigns.createdAt));
  res.json({ success: true, data: rows });
});

router.get("/emails", async (req, res) => {
  const requestedStatus = typeof req.query.status === "string" ? req.query.status : "all";
  if (!(["all", "scheduled", "sent", "failed", "processing"] as const).includes(requestedStatus as "all" | "scheduled" | "sent" | "failed" | "processing")) {
    res.status(400).json({ success: false, message: "Invalid email status" });
    return;
  }
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 50);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, message: "Invalid pagination parameters" });
    return;
  }
  const owner = authenticatedUserId(res);
  const emailStatus = requestedStatus === "all" ? undefined : requestedStatus as typeof emails.$inferSelect.status;
  const rows = await db.select({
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
    .innerJoin(campaigns, and(eq(emails.campaignId, campaigns.id), eq(campaigns.userId, owner)))
    .innerJoin(senders, eq(emails.senderId, senders.id))
    .where(emailStatus === undefined ? eq(campaigns.userId, owner) : and(eq(campaigns.userId, owner), eq(emails.status, emailStatus)))
    .orderBy(desc(emails.scheduledAt))
    .limit(limit)
    .offset((page - 1) * limit);
  res.json({ success: true, data: rows, page, limit });
});

export default router;
