import type { Request, Response } from "express";
import {
  boundarySaveSchema,
  propertyCreateSchema,
  propertyListQuery,
  propertyMapQuery,
  propertyUpdateSchema,
} from "@estatehub/types";
import { z } from "zod";
import { created, ok } from "../../lib/http";
import { ctxOf } from "../../middleware/auth";
import { parse, parseBody, parseQuery } from "../../middleware/validate";
import { propertyService as service } from "./property.service";

const MIME_BY_EXT: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export const propertyController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await service.list(ctxOf(req), parseQuery(req, propertyListQuery));
    return ok(res, data, meta);
  },
  async options(req: Request, res: Response) {
    return ok(res, await service.options(ctxOf(req)));
  },
  async map(req: Request, res: Response) {
    return ok(res, await service.map(ctxOf(req), parseQuery(req, propertyMapQuery)));
  },
  async get(req: Request, res: Response) {
    return ok(res, await service.get(ctxOf(req), req.params.id));
  },
  async create(req: Request, res: Response) {
    return created(res, await service.create(ctxOf(req), parseBody(req, propertyCreateSchema)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), req.params.id, parseBody(req, propertyUpdateSchema)));
  },
  async archive(req: Request, res: Response) {
    return ok(res, await service.archive(ctxOf(req), req.params.id));
  },
  async restore(req: Request, res: Response) {
    return ok(res, await service.restore(ctxOf(req), req.params.id));
  },
  async nearby(req: Request, res: Response) {
    const { radiusKm } = parse(z.object({ radiusKm: z.coerce.number().min(0.1).max(100).default(5) }), req.query);
    return ok(res, await service.nearby(ctxOf(req), req.params.id, radiusKm));
  },
  async saveBoundary(req: Request, res: Response) {
    const { geojson, notes } = parseBody(req, boundarySaveSchema);
    return ok(res, await service.saveBoundary(ctxOf(req), req.params.id, geojson, notes));
  },
  async deleteBoundary(req: Request, res: Response) {
    await service.deleteBoundary(ctxOf(req), req.params.id);
    return ok(res, { deleted: true });
  },
  async uploadImages(req: Request, res: Response) {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const caption = typeof req.body?.caption === "string" && req.body.caption.trim() ? req.body.caption.trim().slice(0, 200) : null;
    return created(res, await service.addImages(ctxOf(req), req.params.id, files, caption));
  },
  async setPrimaryImage(req: Request, res: Response) {
    return ok(res, await service.setPrimaryImage(ctxOf(req), req.params.id, req.params.imageId));
  },
  async deleteImage(req: Request, res: Response) {
    return ok(res, await service.deleteImage(ctxOf(req), req.params.id, req.params.imageId));
  },
  async imageFile(req: Request, res: Response) {
    const file = await service.imageFile(ctxOf(req), req.params.id, req.params.imageId);
    const ext = file.storageKey.split(".").pop() ?? "";
    res.setHeader("Content-Type", MIME_BY_EXT[ext] ?? "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=3600");
    if (file.size) res.setHeader("Content-Length", String(file.size));
    file.stream.pipe(res);
  },
};
