import { Router, type Request, type Response } from "express";
import { analyticsRangeQuery } from "@estatehub/types";
import { asyncHandler, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseQuery } from "../../middleware/validate";
import { analyticsService as service } from "./analytics.service";

export const analyticsController = {
  async overview(req: Request, res: Response) {
    return ok(res, await service.overview(ctxOf(req)));
  },
  async report(req: Request, res: Response) {
    const q = parseQuery(req, analyticsRangeQuery);
    return ok(res, await service.report(ctxOf(req), { months: q.months, propertyId: q.propertyId }));
  },
};

export const analyticsRoutes = Router();
analyticsRoutes.get("/overview", can("dashboard:view"), asyncHandler(analyticsController.overview));
analyticsRoutes.get("/report", can("analytics:read"), asyncHandler(analyticsController.report));
