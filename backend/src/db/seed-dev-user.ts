import dotenv from "dotenv";
import { eq } from "drizzle-orm";

import { db, closeDatabaseConnection } from "./index.js";
import { users } from "./schema/users.js";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

async function main() {
  const googleId = process.env.DEV_USER_GOOGLE_ID;
  const name = process.env.DEV_USER_NAME;
  const email = process.env.DEV_USER_EMAIL;

  if (!googleId || !name || !email) {
    throw new Error("Development user environment variables are missing");
  }

  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.googleId, googleId))
    .limit(1);

  if (existingUser) {
    console.log("Development user already exists.");
    console.log("DEV_USER_ID =", existingUser.id);
    return;
  }

  const [user] = await db
    .insert(users)
    .values({
      googleId,
      name,
      email,
    })
    .returning();

  console.log("Development user created.");
  console.log("DEV_USER_ID =", user.id);
}

main()
  .catch((error) => {
    console.error("Failed to seed development user:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabaseConnection();
  });