import { Router, type Request, type Response } from "express";
import {
  leaseCreateSchema,
  leaseListQuery,
  leaseRenewSchema,
  leaseTerminateSchema,
  leaseUpdateSchema,
} from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseBody, parseQuery } from "../../middleware/validate";
import { leaseService as service, suggestRenewal } from "./lease.service";

export const leaseController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await service.list(ctxOf(req), parseQuery(req, leaseListQuery));
    return ok(res, data, meta);
  },
  async get(req: Request, res: Response) {
    const lease = await service.get(ctxOf(req), req.params.id);
    return ok(res, { ...lease, renewalSuggestion: suggestRenewal(lease) });
  },
  async create(req: Request, res: Response) {
    return created(res, await service.create(ctxOf(req), parseBody(req, leaseCreateSchema)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), req.params.id, parseBody(req, leaseUpdateSchema)));
  },
  async renew(req: Request, res: Response) {
    return created(res, await service.renew(ctxOf(req), req.params.id, parseBody(req, leaseRenewSchema)));
  },
  async terminate(req: Request, res: Response) {
    return ok(res, await service.terminate(ctxOf(req), req.params.id, parseBody(req, leaseTerminateSchema)));
  },
};

export const leaseRoutes = Router();
leaseRoutes.get("/", can("lease:read"), asyncHandler(leaseController.list));
leaseRoutes.post("/", can("lease:write"), asyncHandler(leaseController.create));
leaseRoutes.get("/:id", can("lease:read"), asyncHandler(leaseController.get));
leaseRoutes.patch("/:id", can("lease:write"), asyncHandler(leaseController.update));
leaseRoutes.post("/:id/renew", can("lease:write"), asyncHandler(leaseController.renew));
leaseRoutes.post("/:id/terminate", can("lease:write"), asyncHandler(leaseController.terminate));
