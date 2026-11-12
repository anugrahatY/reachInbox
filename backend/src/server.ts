
import express from "express";
import cors from "cors";
import "./config/env.js";
import { validateEnvironment } from "./config/validate-environment.js";

import queueDashboardRoutes from "./routes/queue-dashboard.routes.js";
import campaignRoutes from "./routes/campaign.routes.js";
import slackRoutes from "./routes/slack.routes.js";
import searchRoutes from "./routes/search.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import queueMonitorRoutes from "./routes/queue-monitor.routes.js";
import { pool, closeDatabaseConnection } from "./db/index.js";
import { emailQueue } from "./queue/email.queue.js";
import { redisConnection, closeRedisConnection } from "./queue/redis.js";

import {
  initializeEmailIndex,
} from "./services/elasticsearch.service.js";

const app = express();
const configuredCorsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const developmentAllowsAnyOrigin = process.env.NODE_ENV !== "production" && configuredCorsOrigins.length === 0;
const allowedCorsOrigins = new Set(configuredCorsOrigins);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || developmentAllowsAnyOrigin || allowedCorsOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "reachInbox-backend",
  });
});

app.get("/health/live", (_req, res) => {
  res.status(200).json({ status: "live", service: "reachInbox-backend" });
});

app.get("/health/ready", async (_req, res) => {
  const [database, redis] = await Promise.allSettled([
    pool.query("SELECT 1"),
    redisConnection.ping(),
  ]);
  const databaseReady = database.status === "fulfilled";
  const redisReady = redis.status === "fulfilled" && redis.value === "PONG";
  const ready = databaseReady && redisReady;
  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    service: "reachInbox-backend",
    checks: { database: databaseReady ? "ok" : "unavailable", redis: redisReady ? "ok" : "unavailable" },
  });
});

app.get("/", (_req, res) => {
  res.json({
    message: "ReachInbox API is running",
  });
});

app.use("/api/campaigns", campaignRoutes);
app.use("/api/slack", slackRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/queues", queueMonitorRoutes);

app.use("/admin/queues", queueDashboardRoutes);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  validateEnvironment("api");
  await initializeEmailIndex().catch((error) => {
    console.error("Elasticsearch index initialization failed; API will continue:", error);
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`ReachInbox API running on port ${PORT}`);
  });

  let shuttingDown = false;

  async function shutdown() {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log("Shutting down API...");

    const shutdownTimeout = setTimeout(() => {
      console.error("API shutdown timed out");
      process.exit(1);
    }, 10_000);
    shutdownTimeout.unref();

    server.close(async () => {
      try {
        await emailQueue.close();
        await closeRedisConnection();
        await closeDatabaseConnection();
        clearTimeout(shutdownTimeout);
        console.log("API shutdown complete");
      } catch (error) {
        clearTimeout(shutdownTimeout);
        console.error("API shutdown failed:", error instanceof Error ? error.message : "unknown error");
        process.exitCode = 1;
      }
    });
  }

  process.on("SIGTERM", () => {
    void shutdown();
  });

  process.on("SIGINT", () => {
    void shutdown();
  });
}

startServer().catch((error) => {
  console.error("API startup failed:", error);
  process.exit(1);
});
