import dotenv from "dotenv";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

import * as schema from "./schema/index.js";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

export const db = drizzle(pool, {
  schema,
});

export async function checkDatabaseConnection() {
  const result = await pool.query(
    "SELECT NOW() AS current_time"
  );

  console.log(
    "PostgreSQL connected:",
    result.rows[0].current_time
  );
}

export async function closeDatabaseConnection() {
  await pool.end();
}
