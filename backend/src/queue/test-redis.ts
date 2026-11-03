import {
  redisConnection,
  closeRedisConnection,
} from "./redis.js";

async function main() {
  try {
    await redisConnection.ping();

    console.log("Redis connection successful!");

    const info = await redisConnection.info("server");

    const version = info
      .split("\r\n")
      .find((line) => line.startsWith("redis_version"));

    console.log(version);
  } catch (error) {
    console.error("Redis connection failed:", error);
    process.exitCode = 1;
  } finally {
    await closeRedisConnection();
  }
}

main();