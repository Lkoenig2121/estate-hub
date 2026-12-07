import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { applicationCreateSchema } from "@estatehub/types";
import { env } from "../../config/env";
import { asyncHandler, created, ok } from "../../lib/http";
import { documentUpload } from "../../middleware/upload";
import { parse } from "../../middleware/validate";
import { applicationService as service } from "./application.service";

/** Multipart bodies carry JSON in a single `data` field alongside `files`. */
function multipartJson(req: Request): unknown {
  const raw = req.body?.data;
  if (typeof raw !== "string") return req.body ?? {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const submitLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: env.NODE_ENV === "test" ? 1000 : 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, error: { code: "RATE_LIMITED", message: "Too many applications from this address. Try again later." } },
});

export const publicRoutes = Router();

publicRoutes.get(
  "/properties/:id",
  asyncHandler(async (req: Request, res: Response) => ok(res, await service.publicListing(req.params.id))),
);

publicRoutes.post(
  "/applications",
  submitLimiter,
  documentUpload.array("files", 5),
  asyncHandler(async (req: Request, res: Response) => {
    const input = parse(applicationCreateSchema, multipartJson(req));
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const result = await service.publicSubmit(input, files, {
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
    });
    return created(res, result);
  }),
);

export { multipartJson };
