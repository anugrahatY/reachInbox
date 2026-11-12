import { Router } from "express";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import { campaigns } from "../db/schema/campaigns.js";
import { emails } from "../db/schema/emails.js";
import { senders } from "../db/schema/senders.js";
import { requireAuth, authenticatedUserId } from "../middleware/auth.middleware.js";
import { createSenderSchema } from "../utils/sender.validation.js";
import { encryptSmtpPassword } from "../services/smtp-crypto.service.js";
import { verifySMTPConnection } from "../services/email.service.js";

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

router.post("/senders/:id/verify", async (req, res) => {
  const senderId = req.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(senderId)) {
    res.status(400).json({ success: false, message: "Invalid sender ID" });
    return;
  }
  const [sender] = await db.select().from(senders).where(and(
    eq(senders.id, senderId),
    eq(senders.userId, authenticatedUserId(res)),
  )).limit(1);
  if (!sender) {
    res.status(404).json({ success: false, message: "Sender not found" });
    return;
  }
  if (!sender.isActive) {
    res.status(400).json({ success: false, message: "Sender is inactive" });
    return;
  }
  try {
    await verifySMTPConnection(sender);
    res.json({ success: true, message: "SMTP connection verified" });
  } catch (error) {
    console.error("SMTP verification failed for sender:", sender.id, error instanceof Error ? error.message : "unknown error");
    res.status(502).json({ success: false, message: "SMTP connection could not be verified. Check the sender host, port, and credentials." });
  }
});
router.get("/campaigns", async (req, res) => {
  const requestedStatus = typeof req.query.status === "string" ? req.query.status : "all";
  if (requestedStatus !== "all" && requestedStatus !== "active") {
    res.status(400).json({ success: false, message: "Invalid campaign status filter" });
    return;
  }
  const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ success: false, message: "Invalid pagination parameters" });
    return;
  }
  const owner = authenticatedUserId(res);
  const where = requestedStatus === "active"
    ? and(eq(campaigns.userId, owner), inArray(campaigns.status, ["scheduled", "processing"]))
    : eq(campaigns.userId, owner);
  const total = await db.$count(campaigns, where);
  const campaignsQuery = db.select({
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
    .where(where)
    .orderBy(desc(campaigns.createdAt));
  const rows = hasPagination ? await campaignsQuery.limit(limit).offset((page - 1) * limit) : await campaignsQuery;
  res.json({ success: true, data: rows, total, page, limit });
});

router.get("/campaigns/:id", async (req, res) => {
  const campaignId = req.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(campaignId)) {
    res.status(400).json({ success: false, message: "Invalid campaign ID" });
    return;
  }

  const [campaign] = await db.select({
    id: campaigns.id,
    name: campaigns.name,
    subject: campaigns.subject,
    body: campaigns.body,
    status: campaigns.status,
    startTime: campaigns.startTime,
  }).from(campaigns).where(and(
    eq(campaigns.id, campaignId),
    eq(campaigns.userId, authenticatedUserId(res)),
  )).limit(1);

  if (!campaign) {
    res.status(404).json({ success: false, message: "Campaign not found" });
    return;
  }

  res.json({ success: true, data: campaign });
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
  const [{ total }] = await db.select({ total: count() }).from(emails)
    .innerJoin(campaigns, and(eq(emails.campaignId, campaigns.id), eq(campaigns.userId, owner)))
    .where(emailStatus === undefined ? eq(campaigns.userId, owner) : and(eq(campaigns.userId, owner), eq(emails.status, emailStatus)));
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
  res.json({ success: true, data: rows, page, limit, total: Number(total) });
});

export default router;
