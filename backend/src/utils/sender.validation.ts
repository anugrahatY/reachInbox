import { z } from "zod";

export const createSenderSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().max(255).optional(),
  smtpHost: z.string().trim().min(1).max(255),
  smtpPort: z.number().int().min(1).max(65535),
  smtpUsername: z.string().trim().min(1).max(255),
  smtpPassword: z.string().min(1).max(950),
  hourlyLimit: z.number().int().min(1).max(10000).default(100),
  minDelaySeconds: z.number().int().min(0).max(86400).default(2),
});

export type CreateSenderInput = z.infer<typeof createSenderSchema>;
