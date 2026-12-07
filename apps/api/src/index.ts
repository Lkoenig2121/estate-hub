import { prisma } from "@estatehub/database";
import { env } from "./config/env";
import { createApp } from "./app";
import { startScheduler } from "./jobs/scheduler";
import { geocoder } from "./integrations/geocoding";
import { stripeEnabled } from "./integrations/stripe";
import { storage } from "./integrations/storage";

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.info(`[api] EstateHub API listening on http://localhost:${env.PORT}`);
  console.info(
    `[api] storage=${storage.name} geocoding=${geocoder.configured ? "google" : "disabled"} stripe=${stripeEnabled() ? "enabled" : "disabled"}`,
  );
  if (!env.DISABLE_JOBS) startScheduler();
});

async function shutdown(signal: string) {
  console.info(`[api] ${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
