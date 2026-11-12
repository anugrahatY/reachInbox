import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { eq, or } from "drizzle-orm";
import { db } from "../db/index.js";
import { users } from "../db/schema/users.js";

let jwksUrl: string | undefined;
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJwks() {
  const configuredUrl = process.env.NEON_AUTH_JWKS_URL;
  if (!configuredUrl) throw new Error("NEON_AUTH_JWKS_URL is not configured");
  if (configuredUrl !== jwksUrl) {
    jwksUrl = configuredUrl;
    remoteJwks = createRemoteJWKSet(new URL(configuredUrl));
  }
  return remoteJwks!;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  if (!token) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  let payload;
  try {
    const issuer = process.env.NEON_AUTH_ISSUER;
    const audience = process.env.NEON_AUTH_AUDIENCE;
    const result = await jwtVerify(token, getJwks(), {
      ...(issuer ? { issuer } : {}),
      ...(audience ? { audience } : {}),
      algorithms: ["RS256", "ES256", "EdDSA"],
    });
    payload = result.payload;
    if (typeof payload.sub !== "string" || !payload.sub) {
      res.status(401).json({ success: false, message: "Invalid authentication token" });
      return;
    }
  } catch (error) {
    if (error instanceof Error && error.message === "NEON_AUTH_JWKS_URL is not configured") {
      res.status(503).json({ success: false, message: "Authentication is not configured" });
      return;
    }
    res.status(401).json({ success: false, message: "Invalid or expired authentication token" });
    return;
  }

  const email = typeof payload.email === "string" ? payload.email : null;
  const name = typeof payload.name === "string" ? payload.name : email?.split("@")[0];
  const avatar = typeof payload.picture === "string"
    ? payload.picture
    : typeof payload.image === "string" ? payload.image : null;
  if (!email || !name || payload.email_verified === false) {
    res.status(403).json({ success: false, message: "Neon Auth profile must include a verified email and name" });
    return;
  }

  try {
    let [user] = await db.select().from(users).where(or(eq(users.googleId, payload.sub!), eq(users.email, email))).limit(1);
    if (user) {
      [user] = await db.update(users).set({ googleId: payload.sub!, email, name, avatar, updatedAt: new Date() }).where(eq(users.id, user.id)).returning();
    } else {
      [user] = await db.insert(users).values({ googleId: payload.sub!, email, name, avatar }).returning();
    }
    res.locals.userId = user!.id;
    res.locals.authUser = { id: user!.id, name: user!.name, email: user!.email, avatar: user!.avatar, emailVerified: payload.email_verified === true };
    next();
  } catch (error) {
    next(error);
  }
}

export function authenticatedUserId(res: Response): string {
  const userId: unknown = res.locals.userId;
  if (typeof userId !== "string") throw new Error("Authenticated user is missing");
  return userId;
}
