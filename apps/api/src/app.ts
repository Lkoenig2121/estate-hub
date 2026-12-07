import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Router } from "express";
import helmet from "helmet";
import { prisma } from "@estatehub/database";
import { corsOrigins, env } from "./config/env";
import { asyncHandler, ok } from "./lib/http";
import { authenticate, requireOrganization } from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./middleware/errors";
import { apiRoutes } from "./routes";
import { authRoutes } from "./modules/auth/auth.routes";
import { platformRoutes } from "./modules/organizations/organization.routes";
import { publicRoutes } from "./modules/applications/public.routes";
import { webhookRoutes } from "./modules/payments/webhook.routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" },
      // The web app previews PDFs from /api/documents/:id/download in an iframe.
      frameguard: false,
      contentSecurityPolicy: { directives: { "frame-ancestors": ["'self'", ...corsOrigins] } },
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || corsOrigins.includes(origin)),
      credentials: true,
    }),
  );

  // Stripe webhooks need the raw body for signature verification.
  app.use("/api/webhooks", express.raw({ type: "application/json", limit: "1mb" }), webhookRoutes);

  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  if (env.NODE_ENV === "development") {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on("finish", () => console.info(`[api] ${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - start}ms)`));
      next();
    });
  }

  app.get(
    "/health",
    asyncHandler(async (_req, res) => {
      await prisma.$queryRaw`SELECT 1`;
      return ok(res, { status: "ok", time: new Date().toISOString() });
    }),
  );

  const api = Router();
  api.use("/auth", authRoutes);
  api.use("/public", publicRoutes);
  api.use("/platform", authenticate, platformRoutes);
  api.use(authenticate, requireOrganization, apiRoutes);
  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
