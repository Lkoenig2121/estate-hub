import { Router, type Request, type Response } from "express";
import { documentListQuery, documentUpdateSchema, documentUploadSchema } from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { documentUpload } from "../../middleware/upload";
import { parse, parseBody, parseQuery } from "../../middleware/validate";
import { documentService as service } from "./document.service";

export const documentController = {
  async list(req: Request, res: Response) {
    const { data, meta } = await service.list(ctxOf(req), parseQuery(req, documentListQuery));
    return ok(res, data, meta);
  },
  async get(req: Request, res: Response) {
    return ok(res, await service.get(ctxOf(req), req.params.id));
  },
  /** multipart/form-data: metadata fields + one or more `files`. */
  async upload(req: Request, res: Response) {
    const input = parse(documentUploadSchema, req.body ?? {});
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    return created(res, await service.upload(ctxOf(req), input, files));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), req.params.id, parseBody(req, documentUpdateSchema)));
  },
  async remove(req: Request, res: Response) {
    await service.remove(ctxOf(req), req.params.id);
    return ok(res, { deleted: true });
  },
  async download(req: Request, res: Response) {
    const file = await service.download(ctxOf(req), req.params.id);
    const disposition = req.query.inline === "1" ? "inline" : "attachment";
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (file.size) res.setHeader("Content-Length", String(file.size));
    file.stream.pipe(res);
  },
};

const c = documentController;

export const documentRoutes = Router();
documentRoutes.get("/", can("document:read"), asyncHandler(c.list));
documentRoutes.post("/", can("document:write"), documentUpload.array("files", 5), asyncHandler(c.upload));
// Download authorizes both staff and tenants inside the service.
documentRoutes.get("/:id/download", asyncHandler(c.download));
documentRoutes.get("/:id", can("document:read"), asyncHandler(c.get));
documentRoutes.patch("/:id", can("document:write"), asyncHandler(c.update));
documentRoutes.delete("/:id", can("document:delete"), asyncHandler(c.remove));
