import {
  checkDatabaseConnection,
  closeDatabaseConnection,
} from "./index.js";

async function main() {
  try {
    await checkDatabaseConnection();

    console.log("Database connection successful!");
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await closeDatabaseConnection();
  }
}

main();