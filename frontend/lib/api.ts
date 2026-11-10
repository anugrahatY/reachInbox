import { getAuthClient } from "./auth";

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  const auth = getAuthClient();
  if (!auth) throw new Error("Google sign-in is not configured. Set NEXT_PUBLIC_NEON_AUTH_URL in frontend/.env.local and restart the frontend.");
  const token = await auth.getJWTToken();
  if (!token) throw new Error("Your session expired. Sign in again.");
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init.headers },
    });
  } catch {
    throw new Error(
      `Could not reach the backend for ${path}. Check that NEXT_PUBLIC_API_URL is correct, the backend is online, and backend CORS allows this frontend's production origin.`,
    );
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error(
      `Backend returned a non-JSON response (HTTP ${response.status}) for ${path}. Check that NEXT_PUBLIC_API_URL points to the deployed backend and that this route is available.`,
    );
  }

  let result: { message?: string } & T;
  try {
    result = await response.json() as { message?: string } & T;
  } catch {
    throw new Error(`Backend returned invalid JSON (HTTP ${response.status}) for ${path}.`);
  }
  if (!response.ok) throw new Error(result.message ?? "Request failed");
  return result;
}

export interface Sender { id: string; email: string; name: string | null; hourlyLimit: number; minDelaySeconds: number; isActive: boolean }
export interface Campaign { campaign: { id: string; name: string | null; subject: string; status: string; startTime: string }; senderEmail: string; totalEmails: number }
export interface EmailRow { id: string; campaignName: string | null; senderEmail: string; recipient: string; subject: string; scheduledAt: string; sentAt: string | null; status: string; error: string | null }
