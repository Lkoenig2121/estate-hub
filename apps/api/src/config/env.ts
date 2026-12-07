import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** Monorepo root: the nearest ancestor containing pnpm-workspace.yaml. */
function findRepoRoot(start: string): string {
  let dir = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(resolve(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

export const repoRoot = findRepoRoot(dirname(fileURLToPath(import.meta.url)));

// Load the monorepo-root .env (real environment variables take precedence).
if (existsSync(resolve(repoRoot, ".env"))) loadDotenv({ path: resolve(repoRoot, ".env") });

const blank = (v: unknown) => (v === "" ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(8000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  GOOGLE_MAPS_SERVER_KEY: z.preprocess(blank, z.string().optional()),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage"),
  S3_BUCKET: z.preprocess(blank, z.string().optional()),
  S3_REGION: z.preprocess(blank, z.string().optional()),
  S3_ENDPOINT: z.preprocess(blank, z.string().url().optional()),
  S3_ACCESS_KEY_ID: z.preprocess(blank, z.string().optional()),
  S3_SECRET_ACCESS_KEY: z.preprocess(blank, z.string().optional()),
  STRIPE_SECRET_KEY: z.preprocess(blank, z.string().optional()),
  STRIPE_WEBHOOK_SECRET: z.preprocess(blank, z.string().optional()),
  DISABLE_JOBS: z.preprocess((v) => v === "true" || v === "1", z.boolean()).default(false),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid API environment configuration:");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

if (parsed.data.NODE_ENV === "production" && parsed.data.JWT_SECRET.startsWith("change-me")) {
  console.error("Refusing to start in production with the example JWT_SECRET.");
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === "production";
export const corsOrigins = env.CORS_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
