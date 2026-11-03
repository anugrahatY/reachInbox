import { Queue } from "bullmq";
import { redisConnection } from "./redis.js";

export interface EmailJobData {
  emailId: string;
  campaignId: string;
  senderId: string;
  scheduledAt: string;
}

export const EMAIL_QUEUE_NAME = "email-queue";

export const emailQueue = new Queue<EmailJobData>(
  EMAIL_QUEUE_NAME,
  {
    connection: redisConnection,

    defaultJobOptions: {
      attempts: 3,

      backoff: {
        type: "exponential",
        delay: 5000,
      },

      removeOnComplete: {
        age: 24 * 60 * 60,
        count: 10000,
      },

      removeOnFail: false,
    },
  }
);