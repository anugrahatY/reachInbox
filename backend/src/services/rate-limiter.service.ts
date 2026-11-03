
import { redisConnection } from "../queue/redis.js";

const reserveScript = `
local time = redis.call("TIME")
local now = (tonumber(time[1]) * 1000) + math.floor(tonumber(time[2]) / 1000)

local senderLimit = tonumber(ARGV[1])
local campaignLimit = tonumber(ARGV[2])
local globalLimit = tonumber(ARGV[3])
local delay = tonumber(ARGV[4])

local reservationExists = redis.call("EXISTS", KEYS[5])

if reservationExists == 1 then
  return {1, 0, "none"}
end

local windowStart = math.floor(now / 3600000) * 3600000
local windowEnd = windowStart + 3600000
local senderCounterKey = KEYS[1] .. ":" .. tostring(windowStart)
local campaignCounterKey = KEYS[2] .. ":" .. tostring(windowStart)
local globalCounterKey = KEYS[3] .. ":" .. tostring(windowStart)

local senderCount = tonumber(redis.call("GET", senderCounterKey) or "0")
local campaignCount = tonumber(redis.call("GET", campaignCounterKey) or "0")
local globalCount = tonumber(redis.call("GET", globalCounterKey) or "0")

if (globalLimit > 0 and globalCount >= globalLimit) or senderCount >= senderLimit or campaignCount >= campaignLimit then
  return {0, windowEnd - now, "hourly_limit"}
end

local nextSendAt = tonumber(redis.call("GET", KEYS[4]) or "0")

if now < nextSendAt then
  return {0, nextSendAt - now, "min_delay"}
end

redis.call("INCR", senderCounterKey)
redis.call("INCR", campaignCounterKey)
if globalLimit > 0 then redis.call("INCR", globalCounterKey) end
redis.call("PEXPIRE", senderCounterKey, windowEnd - now + 60000)
redis.call("PEXPIRE", campaignCounterKey, windowEnd - now + 60000)
if globalLimit > 0 then redis.call("PEXPIRE", globalCounterKey, windowEnd - now + 60000) end
redis.call("SET", KEYS[5], "1", "EX", 7200)

if delay > 0 then
  redis.call("SET", KEYS[4], tostring(now + delay), "PX", delay + 1000)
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
  campaignId: string,
  emailId: string,
  senderHourlyLimit: number,
  campaignHourlyLimit: number,
  globalHourlyLimit: number | null,
  minDelaySeconds: number
): Promise<RateLimitResult> {
  if (!Number.isInteger(senderHourlyLimit) || senderHourlyLimit < 1 || !Number.isInteger(campaignHourlyLimit) || campaignHourlyLimit < 1) {
    throw new Error("Sender and campaign hourly limits must be positive integers");
  }
  if (globalHourlyLimit !== null && (!Number.isInteger(globalHourlyLimit) || globalHourlyLimit < 1)) {
    throw new Error("Global hourly limit must be a positive integer");
  }

  if (!Number.isFinite(minDelaySeconds) || minDelaySeconds < 0) {
    throw new Error("Minimum delay must be non-negative");
  }

  const result = await redisConnection.eval(
    reserveScript,
    5,
    `rate-limit:sender:${senderId}:hour`,
    `rate-limit:campaign:${campaignId}:hour`,
    "rate-limit:global:hour",
    `rate-limit:sender:${senderId}:next`,
    `rate-limit:reservation:${emailId}`,
    String(senderHourlyLimit),
    String(campaignHourlyLimit),
    String(globalHourlyLimit ?? 0),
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
