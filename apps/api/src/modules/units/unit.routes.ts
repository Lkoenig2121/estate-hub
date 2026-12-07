import { Router, type Request, type Response } from "express";
import { unitCreateSchema, unitListQuery, unitUpdateSchema } from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseBody, parseQuery } from "../../middleware/validate";
import { unitService as service } from "./unit.service";

export const unitController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await service.list(ctxOf(req), parseQuery(req, unitListQuery));
    return ok(res, data, meta);
  },
  async get(req: Request, res: Response) {
    return ok(res, await service.get(ctxOf(req), req.params.id));
  },
  async create(req: Request, res: Response) {
    return created(res, await service.create(ctxOf(req), parseBody(req, unitCreateSchema)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), req.params.id, parseBody(req, unitUpdateSchema)));
  },
  async archive(req: Request, res: Response) {
    return ok(res, await service.archive(ctxOf(req), req.params.id));
  },
  async restore(req: Request, res: Response) {
    return ok(res, await service.restore(ctxOf(req), req.params.id));
  },
};

export const unitRoutes = Router();
unitRoutes.get("/", can("unit:read"), asyncHandler(unitController.list));
unitRoutes.post("/", can("unit:write"), asyncHandler(unitController.create));
unitRoutes.get("/:id", can("unit:read"), asyncHandler(unitController.get));
unitRoutes.patch("/:id", can("unit:write"), asyncHandler(unitController.update));
unitRoutes.delete("/:id", can("unit:write"), asyncHandler(unitController.archive));
unitRoutes.post("/:id/archive", can("unit:write"), asyncHandler(unitController.archive));
unitRoutes.post("/:id/restore", can("unit:write"), asyncHandler(unitController.restore));
