
import { redisConnection } from "../queue/redis.js";

const reserveScript = `
local time = redis.call("TIME")
local now = (tonumber(time[1]) * 1000) + math.floor(tonumber(time[2]) / 1000)

local limit = tonumber(ARGV[1])
local delay = tonumber(ARGV[2])

local reservationExists = redis.call("EXISTS", KEYS[3])

if reservationExists == 1 then
  return {1, 0, "none"}
end

local windowStart = math.floor(now / 3600000) * 3600000
local windowEnd = windowStart + 3600000
local counterKey = KEYS[1] .. ":" .. tostring(windowStart)

local count = tonumber(redis.call("GET", counterKey) or "0")

if count >= limit then
  return {0, windowEnd - now, "hourly_limit"}
end

local nextSendAt = tonumber(redis.call("GET", KEYS[2]) or "0")

if now < nextSendAt then
  return {0, nextSendAt - now, "min_delay"}
end

redis.call("INCR", counterKey)
redis.call("PEXPIRE", counterKey, windowEnd - now + 60000)
redis.call("SET", KEYS[3], "1", "EX", 7200)

if delay > 0 then
  redis.call("SET", KEYS[2], tostring(now + delay), "PX", delay + 1000)
end

return {1, 0, "none"}
`;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
  reason: "hourly_limit" | "min_delay" | null;
}

export async function reserveSendSlot(
  senderId: string,
  emailId: string,
  hourlyLimit: number,
  minDelaySeconds: number
): Promise<RateLimitResult> {
  if (!Number.isInteger(hourlyLimit) || hourlyLimit < 1) {
    throw new Error("Hourly limit must be a positive integer");
  }

  if (!Number.isFinite(minDelaySeconds) || minDelaySeconds < 0) {
    throw new Error("Minimum delay must be non-negative");
  }

  const result = await redisConnection.eval(
    reserveScript,
    3,
    `rate-limit:sender:${senderId}:hour`,
    `rate-limit:sender:${senderId}:next`,
    `rate-limit:reservation:${emailId}`,
    String(hourlyLimit),
    String(Math.ceil(minDelaySeconds * 1000))
  ) as [number, number, string];

  const reason =
    result[2] === "hourly_limit" || result[2] === "min_delay"
      ? result[2]
      : null;

  return {
    allowed: Number(result[0]) === 1,
    retryAfterMs: Math.max(0, Number(result[1])),
    reason,
  };
}
