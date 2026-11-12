type ProcessRole = "api" | "worker";

export function validateEnvironment(role: ProcessRole) {
  if (process.env.NODE_ENV !== "production") return;

  const required = [
    "DATABASE_URL",
    "REDIS_URL",
    "ELASTICSEARCH_URL",
    "NEON_AUTH_JWKS_URL",
    "SMTP_CREDENTIAL_ENCRYPTION_KEY",
  ];
  if (role === "api") required.push("CORS_ORIGINS");

  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) {
    throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
  }

  if (!/^[a-fA-F0-9]{64}$/.test(process.env.SMTP_CREDENTIAL_ENCRYPTION_KEY ?? "")) {
    throw new Error("SMTP_CREDENTIAL_ENCRYPTION_KEY must be 64 hexadecimal characters");
  }

  const urls = ["DATABASE_URL", "REDIS_URL", "ELASTICSEARCH_URL", "NEON_AUTH_JWKS_URL"];
  for (const key of urls) {
    try {
      new URL(process.env[key]!);
    } catch {
      throw new Error(`${key} must be a valid URL`);
    }
  }
}
