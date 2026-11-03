import { emailQueue, EmailJobData } from "./email.queue.js";

export async function enqueueEmail(data: EmailJobData) {
  const scheduledTime = new Date(data.scheduledAt).getTime();

  if (Number.isNaN(scheduledTime)) {
    throw new Error("Invalid email scheduledAt value");
  }

  const delay = Math.max(0, scheduledTime - Date.now());

  return emailQueue.add("send-email", data, {
    jobId: data.emailId,
    delay,
  });
}