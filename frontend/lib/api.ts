import { getAuthClient } from "./auth";

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  const auth = getAuthClient();
  if (!auth) throw new Error("Google sign-in is not configured. Set NEXT_PUBLIC_NEON_AUTH_URL in frontend/.env.local and restart the frontend.");
  const token = await auth.getJWTToken();
  if (!token) throw new Error("Your session expired. Sign in again.");
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init.headers },
  });
  const result = await response.json() as { message?: string } & T;
  if (!response.ok) throw new Error(result.message ?? "Request failed");
  return result;
}

export interface Sender { id: string; email: string; name: string | null; hourlyLimit: number; minDelaySeconds: number; isActive: boolean }
export interface Campaign { campaign: { id: string; name: string | null; subject: string; status: string; startTime: string }; senderEmail: string; totalEmails: number }
export interface EmailRow { id: string; campaignName: string | null; senderEmail: string; recipient: string; subject: string; scheduledAt: string; sentAt: string | null; status: string; error: string | null }
