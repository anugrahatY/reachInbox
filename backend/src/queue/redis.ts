import dotenv from "dotenv";
import {Redis} from "ioredis";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

export const redisConnection = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
});

redisConnection.on("connect", () => {
  console.log("Redis connecting...");
});

redisConnection.on("ready", () => {
  console.log("Redis connection ready");
});

redisConnection.on("error", (error) => {
  console.error("Redis connection error:", error);
});

export async function closeRedisConnection() {
  await redisConnection.quit();
}