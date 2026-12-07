import { execSync } from "node:child_process";
import { resolve } from "node:path";

/** Applies all migrations to the dedicated test database before the suite runs. */
export default function setup() {
  const url = process.env.DATABASE_URL;
  if (!url || !url.includes("_test")) {
    throw new Error(`Refusing to run integration tests against a non-test database: ${url}`);
  }
  execSync("pnpm exec prisma migrate deploy", {
    cwd: resolve(__dirname, "../../../packages/database"),
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
