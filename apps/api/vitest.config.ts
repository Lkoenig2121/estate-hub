import { defineConfig } from "vitest/config";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";

loadEnv({ path: resolve(__dirname, "../../.env") });

const testDb =
  process.env.TEST_DATABASE_URL ?? "postgresql://estatehub:estatehub@localhost:5432/estatehub_test?schema=public";

// Applied to process.env here so global setup and every worker use the test database.
const testEnv = {
  NODE_ENV: "test",
  DATABASE_URL: testDb,
  JWT_SECRET: "test-secret-test-secret-test-secret",
  BCRYPT_ROUNDS: "4",
  DISABLE_JOBS: "true",
  STORAGE_DRIVER: "local",
  STORAGE_LOCAL_DIR: resolve(__dirname, "../../storage-test"),
  GOOGLE_MAPS_SERVER_KEY: "",
  STRIPE_SECRET_KEY: "",
};
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    // Integration tests share one database; run files sequentially.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: testEnv,
  },
});
