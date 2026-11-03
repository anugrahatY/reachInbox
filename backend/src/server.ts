import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import campaignRoutes from "./routes/campaign.routes.js";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL ?? "http://localhost:3001",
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

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`ReachInbox API running on port ${PORT}`);
});

async function shutdown() {
  console.log("Shutting down API...");

  server.close(() => {
    console.log("API server closed");
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);