
import express from "express";
import cors from "cors";
import "./config/env.js";

import queueDashboardRoutes from "./routes/queue-dashboard.routes.js";
import campaignRoutes from "./routes/campaign.routes.js";
import slackRoutes from "./routes/slack.routes.js";
import searchRoutes from "./routes/search.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import queueMonitorRoutes from "./routes/queue-monitor.routes.js";

import {
  initializeEmailIndex,
} from "./services/elasticsearch.service.js";

const app = express();

app.use(
  cors({
    origin: true,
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

    server.close(() => {
      console.log("API server closed");
      process.exit(0);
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
