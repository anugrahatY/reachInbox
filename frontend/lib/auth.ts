import { createInternalNeonAuth } from "@neon/auth";
import { BetterAuthReactAdapter, type BetterAuthReactAdapterInstance } from "@neon/auth/react/adapters";

const url = process.env.NEXT_PUBLIC_NEON_AUTH_URL?.trim();
type AuthClient = ReturnType<typeof createInternalNeonAuth<BetterAuthReactAdapterInstance>>;
let client: AuthClient | undefined;

export function isAuthConfigured(): boolean {
  return Boolean(url);
}

export function getAuthClient(): AuthClient | null {
  if (!url) return null;
  client ??= createInternalNeonAuth<BetterAuthReactAdapterInstance>(url, { adapter: BetterAuthReactAdapter() });
  return client;
}
