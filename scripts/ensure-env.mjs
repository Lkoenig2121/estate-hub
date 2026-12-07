// Creates a local .env from .env.example on first run so that
// `pnpm install && docker compose up -d && pnpm dev` works out of the box.
// A random JWT secret is generated; nothing is ever overwritten.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
const examplePath = join(root, ".env.example");

if (!existsSync(envPath) && existsSync(examplePath)) {
  const secret = randomBytes(48).toString("base64url");
  const content = readFileSync(examplePath, "utf8").replace(
    "JWT_SECRET=change-me-to-a-long-random-string",
    `JWT_SECRET=${secret}`,
  );
  writeFileSync(envPath, content);
  console.log("[estatehub] Created .env from .env.example (with a generated JWT_SECRET).");
}
