import { Router, type Request, type Response } from "express";
import { tenantCreateSchema, tenantListQuery, tenantUpdateSchema } from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseBody, parseQuery } from "../../middleware/validate";
import { tenantService as service } from "./tenant.service";

export const tenantController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await service.list(ctxOf(req), parseQuery(req, tenantListQuery));
    return ok(res, data, meta);
  },
  async options(req: Request, res: Response) {
    return ok(res, await service.options(ctxOf(req)));
  },
  async get(req: Request, res: Response) {
    return ok(res, await service.get(ctxOf(req), req.params.id));
  },
  async create(req: Request, res: Response) {
    return created(res, await service.create(ctxOf(req), parseBody(req, tenantCreateSchema)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), req.params.id, parseBody(req, tenantUpdateSchema)));
  },
  async archive(req: Request, res: Response) {
    return ok(res, await service.archive(ctxOf(req), req.params.id));
  },
  async invite(req: Request, res: Response) {
    return created(res, await service.invite(ctxOf(req), req.params.id));
  },
};

export const tenantRoutes = Router();
tenantRoutes.get("/", can("tenant:read"), asyncHandler(tenantController.list));
tenantRoutes.get("/options", can("tenant:read"), asyncHandler(tenantController.options));
tenantRoutes.post("/", can("tenant:write"), asyncHandler(tenantController.create));
tenantRoutes.get("/:id", can("tenant:read"), asyncHandler(tenantController.get));
tenantRoutes.patch("/:id", can("tenant:write"), asyncHandler(tenantController.update));
tenantRoutes.delete("/:id", can("tenant:write"), asyncHandler(tenantController.archive));
tenantRoutes.post("/:id/invite", can("tenant:invite"), asyncHandler(tenantController.invite));
