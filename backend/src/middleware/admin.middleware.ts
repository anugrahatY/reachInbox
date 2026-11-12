import type { NextFunction, Request, Response } from "express";

function configuredAdminEmails() {
  return new Set((process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean));
}

export function isConfiguredAdminEmail(email: string) {
  const admins = configuredAdminEmails();
  return admins.size > 0 && admins.has(email.trim().toLowerCase());
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  const admins = configuredAdminEmails();
  if (admins.size === 0) {
    res.status(503).json({ success: false, message: "Queue administrator access is not configured" });
    return;
  }

  const email: unknown = res.locals.authUser?.email;
  const emailVerified: unknown = res.locals.authUser?.emailVerified;
  if (typeof email !== "string" || emailVerified !== true || !admins.has(email.trim().toLowerCase())) {
    res.status(403).json({ success: false, message: "Administrator access required" });
    return;
  }

  next();
}
