import { Router, type Request, type Response } from "express";
import {
  maintenanceCreateSchema,
  maintenanceListQuery,
  maintenanceUpdateSchema,
  vendorCreateSchema,
  vendorUpdateSchema,
  workOrderCreateSchema,
  workOrderListQuery,
  workOrderUpdateSchema,
} from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { documentUpload } from "../../middleware/upload";
import { parse, parseBody, parseQuery } from "../../middleware/validate";
import { multipartJson } from "../applications/public.routes";
import { maintenanceService, vendorService, workOrderService } from "./maintenance.service";

const files = (req: Request) => (req.files as Express.Multer.File[] | undefined) ?? [];

export const maintenanceController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await maintenanceService.list(ctxOf(req), parseQuery(req, maintenanceListQuery));
    return ok(res, data, meta);
  },
  async get(req: Request, res: Response) {
    return ok(res, await maintenanceService.get(ctxOf(req), req.params.id));
  },
  /** Accepts JSON, or multipart with a `data` JSON field plus `files` (photos). */
  async create(req: Request, res: Response) {
    const input = parse(maintenanceCreateSchema, req.is("multipart/form-data") ? multipartJson(req) : req.body);
    return created(res, await maintenanceService.create(ctxOf(req), input, files(req)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await maintenanceService.update(ctxOf(req), req.params.id, parseBody(req, maintenanceUpdateSchema)));
  },
  async addPhotos(req: Request, res: Response) {
    return created(res, await maintenanceService.addPhotos(ctxOf(req), req.params.id, files(req)));
  },
  async listWorkOrders(req: Request, res: Response) {
    const { data, meta } = await workOrderService.list(ctxOf(req), parseQuery(req, workOrderListQuery));
    return ok(res, data, meta);
  },
  async getWorkOrder(req: Request, res: Response) {
    return ok(res, await workOrderService.get(ctxOf(req), req.params.id));
  },
  async createWorkOrder(req: Request, res: Response) {
    return created(res, await workOrderService.create(ctxOf(req), parseBody(req, workOrderCreateSchema)));
  },
  async updateWorkOrder(req: Request, res: Response) {
    return ok(res, await workOrderService.update(ctxOf(req), req.params.id, parseBody(req, workOrderUpdateSchema)));
  },
  async listVendors(req: Request, res: Response) {
    return ok(res, await vendorService.list(ctxOf(req), req.query.includeInactive === "true"));
  },
  async createVendor(req: Request, res: Response) {
    return created(res, await vendorService.create(ctxOf(req), parseBody(req, vendorCreateSchema)));
  },
  async updateVendor(req: Request, res: Response) {
    return ok(res, await vendorService.update(ctxOf(req), req.params.id, parseBody(req, vendorUpdateSchema)));
  },
};

const c = maintenanceController;

export const maintenanceRoutes = Router();
maintenanceRoutes.get("/", can("maintenance:read"), asyncHandler(c.list));
maintenanceRoutes.post("/", can("maintenance:write"), documentUpload.array("files", 5), asyncHandler(c.create));
maintenanceRoutes.get("/:id", can("maintenance:read"), asyncHandler(c.get));
maintenanceRoutes.patch("/:id", can("maintenance:write"), asyncHandler(c.update));
maintenanceRoutes.post("/:id/photos", can("maintenance:write"), documentUpload.array("files", 5), asyncHandler(c.addPhotos));

export const workOrderRoutes = Router();
workOrderRoutes.get("/", can("maintenance:read"), asyncHandler(c.listWorkOrders));
workOrderRoutes.post("/", can("maintenance:write"), asyncHandler(c.createWorkOrder));
workOrderRoutes.get("/:id", can("maintenance:read"), asyncHandler(c.getWorkOrder));
workOrderRoutes.patch("/:id", can("maintenance:write"), asyncHandler(c.updateWorkOrder));

export const vendorRoutes = Router();
vendorRoutes.get("/", can("maintenance:read"), asyncHandler(c.listVendors));
vendorRoutes.post("/", can("vendor:write"), asyncHandler(c.createVendor));
vendorRoutes.patch("/:id", can("vendor:write"), asyncHandler(c.updateVendor));
