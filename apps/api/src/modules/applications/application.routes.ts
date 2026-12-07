import { Router, type Request, type Response } from "express";
import {
  applicationCreateSchema,
  applicationDecisionSchema,
  applicationListQuery,
  applicationScreeningSchema,
  applicationUpdateSchema,
} from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseBody, parseQuery } from "../../middleware/validate";
import { applicationService as service } from "./application.service";

export const applicationController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await service.list(ctxOf(req), parseQuery(req, applicationListQuery));
    return ok(res, data, meta);
  },
  async get(req: Request, res: Response) {
    return ok(res, await service.get(ctxOf(req), req.params.id));
  },
  async create(req: Request, res: Response) {
    return created(res, await service.create(ctxOf(req), parseBody(req, applicationCreateSchema)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), req.params.id, parseBody(req, applicationUpdateSchema)));
  },
  async decide(req: Request, res: Response) {
    return ok(res, await service.decide(ctxOf(req), req.params.id, parseBody(req, applicationDecisionSchema)));
  },
  async screening(req: Request, res: Response) {
    return ok(res, await service.updateScreening(ctxOf(req), req.params.id, parseBody(req, applicationScreeningSchema)));
  },
};

export const applicationRoutes = Router();
applicationRoutes.get("/", can("application:read"), asyncHandler(applicationController.list));
applicationRoutes.post("/", can("application:review"), asyncHandler(applicationController.create));
applicationRoutes.get("/:id", can("application:read"), asyncHandler(applicationController.get));
applicationRoutes.patch("/:id", can("application:review"), asyncHandler(applicationController.update));
applicationRoutes.post("/:id/status", can("application:review"), asyncHandler(applicationController.decide));
applicationRoutes.put("/:id/screening", can("application:review"), asyncHandler(applicationController.screening));
