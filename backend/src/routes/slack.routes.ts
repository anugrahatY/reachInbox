import { Router } from "express";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";

import { db } from "../db/index.js";
import { slackIntegrations } from "../db/schema/integrations.js";
import { redisConnection } from "../queue/redis.js";
import { encryptSlackToken } from "../services/slack-crypto.service.js";
import { decryptSlackToken } from "../services/slack-crypto.service.js";
import { WebClient } from "@slack/web-api";
import { requireAuth, authenticatedUserId } from "../middleware/auth.middleware.js";

const router = Router();

router.get("/connect", requireAuth, async (_req, res) => {
  const clientId = process.env.SLACK_CLIENT_ID;
  const redirectUri = process.env.SLACK_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    res.status(500).json({ error: "Slack OAuth is not configured" });
    return;
  }

  const state = randomBytes(32).toString("hex");

  await redisConnection.set(
    `slack:oauth:state:${state}`,
    authenticatedUserId(res),
    "EX",
    600
  );

  const params = new URLSearchParams({
    client_id: clientId,
    scope: "chat:write,channels:read",
    redirect_uri: redirectUri,
    state,
  });

  res.json({
    authorizeUrl: `https://slack.com/oauth/v2/authorize?${params.toString()}`,
  });
});

router.get("/callback", async (req, res) => {
  const code = String(req.query.code ?? "");
  const state = String(req.query.state ?? "");
  const oauthError = req.query.error;

  if (oauthError) {
    res.redirect(`${process.env.FRONTEND_URL}/settings?slack=error`);
    return;
  }

  if (!code || !state) {
    res.status(400).send("Missing OAuth code or state");
    return;
  }

  const stateKey = `slack:oauth:state:${state}`;
  const userId = await redisConnection.get(stateKey);

  if (!userId) {
    res.status(400).send("Invalid or expired OAuth state");
    return;
  }

  await redisConnection.del(stateKey);

  const response = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      code,
      client_id: process.env.SLACK_CLIENT_ID!,
      client_secret: process.env.SLACK_CLIENT_SECRET!,
      redirect_uri: process.env.SLACK_REDIRECT_URI!,
    }),
  });

  const result = await response.json() as {
    ok: boolean;
    error?: string;
    access_token?: string;
    team?: { id?: string; name?: string };
    bot_user_id?: string;
  };

  if (
    !response.ok ||
    !result.ok ||
    !result.access_token ||
    !result.team?.id
  ) {
    console.error("Slack OAuth failed:", result.error);
    res.redirect(`${process.env.FRONTEND_URL}/settings?slack=error`);
    return;
  }

  await db
    .insert(slackIntegrations)
    .values({
      userId,
      teamId: result.team.id,
      teamName: result.team.name ?? null,
      accessTokenEncrypted: encryptSlackToken(result.access_token),
      botUserId: result.bot_user_id ?? null,
      connected: true,
    })
    .onConflictDoUpdate({
      target: [
        slackIntegrations.userId,
        slackIntegrations.teamId,
      ],
      set: {
        teamName: result.team.name ?? null,
        accessTokenEncrypted: encryptSlackToken(result.access_token),
        botUserId: result.bot_user_id ?? null,
        connected: true,
        updatedAt: new Date(),
      },
    });

  res.redirect(`${process.env.FRONTEND_URL}/settings?slack=connected`);
});

router.use(requireAuth);

router.get("/status", async (_req, res) => {
  const [integration] = await db
    .select({
      teamId: slackIntegrations.teamId,
      teamName: slackIntegrations.teamName,
      channelId: slackIntegrations.channelId,
      connected: slackIntegrations.connected,
    })
    .from(slackIntegrations)
    .where(eq(slackIntegrations.userId, authenticatedUserId(res)))
    .limit(1);

  res.json({
    connected: integration?.connected ?? false,
    teamName: integration?.teamName ?? null,
    channelId: integration?.channelId ?? null,
  });
});

router.get("/channels", async (_req, res) => {
  const [integration] = await db
    .select()
    .from(slackIntegrations)
    .where(eq(slackIntegrations.userId, authenticatedUserId(res)))
    .limit(1);

  if (!integration?.connected) {
    res.status(400).json({ error: "Slack is not connected" });
    return;
  }

  const client = new WebClient(
    decryptSlackToken(integration.accessTokenEncrypted)
  );

  const result = await client.conversations.list({
    types: "public_channel",
    limit: 200,
  });

  res.json({
    channels: (result.channels ?? []).map((channel) => ({
      id: channel.id,
      name: channel.name,
    })),
  });
});

router.post("/channel", async (req, res) => {
  const channelId = String(req.body.channelId ?? "");

  if (!channelId) {
    res.status(400).json({ error: "channelId is required" });
    return;
  }

  const [integration] = await db
    .select()
    .from(slackIntegrations)
    .where(eq(slackIntegrations.userId, authenticatedUserId(res)))
    .limit(1);

  if (!integration?.connected) {
    res.status(400).json({ error: "Slack is not connected" });
    return;
  }

  const client = new WebClient(
    decryptSlackToken(integration.accessTokenEncrypted)
  );

  const channelResult = await client.conversations.info({
    channel: channelId,
  });

  if (!channelResult.ok) {
    res.status(400).json({ error: "Unable to access this Slack channel" });
    return;
  }

  await db
    .update(slackIntegrations)
    .set({
      channelId,
      updatedAt: new Date(),
    })
    .where(eq(slackIntegrations.id, integration.id));

  res.json({ success: true, channelId });
});

router.delete("/disconnect", async (_req, res) => {
  await db
    .delete(slackIntegrations)
    .where(eq(slackIntegrations.userId, authenticatedUserId(res)));

  res.json({ success: true });
});

export default router;
