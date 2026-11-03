import { z } from "zod";

export const createCampaignSchema = z.object({
  senderId: z.string().uuid(),

  name: z.string().trim().max(255).optional(),

  subject: z.string().trim().min(1).max(998),

  body: z.string().min(1),

  recipients: z
    .array(z.string().trim().email().max(255))
    .min(1)
    .max(5000),

  startTime: z.coerce.date(),

  delaySeconds: z.number().int().min(0).max(86400).default(2),

  hourlyLimit: z.number().int().min(1).max(10000).default(100),

  idempotencyKey: z.string().trim().min(1).max(255),
}).superRefine((data, ctx) => {
  const normalized = data.recipients.map((email) =>
    email.toLowerCase()
  );

  if (new Set(normalized).size !== normalized.length) {
    ctx.addIssue({
      code: "custom",
      path: ["recipients"],
      message: "Duplicate recipient email addresses are not allowed",
    });
  }
});

export type CreateCampaignInput = z.infer<
  typeof createCampaignSchema
>;