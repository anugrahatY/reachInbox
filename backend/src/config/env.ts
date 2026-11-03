import { existsSync } from "node:fs";
import { resolve } from "node:path";
import dotenv from "dotenv";

let loaded = false;

export function loadEnvironment() {
  if (loaded) return;
  loaded = true;
  const cwd = process.cwd();
  const configuredPath = process.env.ENV_FILE;
  const candidates = configuredPath
    ? [resolve(cwd, configuredPath)]
    : [resolve(cwd, ".env"), resolve(cwd, "../.env"), resolve(cwd, "backend/.env")];
  const envPath = candidates.find((candidate) => existsSync(candidate));
  if (envPath) dotenv.config({ path: envPath });
}

loadEnvironment();
