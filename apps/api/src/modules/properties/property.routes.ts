import { Router } from "express";
import { asyncHandler } from "../../lib/http";
import { requirePermission as can } from "../../middleware/auth";
import { imageUpload } from "../../middleware/upload";
import { propertyController as c } from "./property.controller";

export const propertyRoutes = Router();

propertyRoutes.get("/", can("property:read"), asyncHandler(c.list));
propertyRoutes.get("/options", can("property:read"), asyncHandler(c.options));
propertyRoutes.get("/map", can("property:read"), asyncHandler(c.map));
propertyRoutes.post("/", can("property:write"), asyncHandler(c.create));
propertyRoutes.get("/:id", can("property:read"), asyncHandler(c.get));
propertyRoutes.patch("/:id", can("property:write"), asyncHandler(c.update));
// DELETE archives (soft delete) – financial history must be preserved.
propertyRoutes.delete("/:id", can("property:archive"), asyncHandler(c.archive));
propertyRoutes.post("/:id/archive", can("property:archive"), asyncHandler(c.archive));
propertyRoutes.post("/:id/restore", can("property:archive"), asyncHandler(c.restore));
propertyRoutes.get("/:id/nearby", can("property:read"), asyncHandler(c.nearby));

propertyRoutes.put("/:id/boundary", can("property:boundary"), asyncHandler(c.saveBoundary));
propertyRoutes.delete("/:id/boundary", can("property:boundary"), asyncHandler(c.deleteBoundary));

propertyRoutes.post("/:id/images", can("property:write"), imageUpload.array("files", 10), asyncHandler(c.uploadImages));
propertyRoutes.post("/:id/images/:imageId/primary", can("property:write"), asyncHandler(c.setPrimaryImage));
propertyRoutes.delete("/:id/images/:imageId", can("property:write"), asyncHandler(c.deleteImage));
propertyRoutes.get("/:id/images/:imageId/file", can("property:read"), asyncHandler(c.imageFile));
