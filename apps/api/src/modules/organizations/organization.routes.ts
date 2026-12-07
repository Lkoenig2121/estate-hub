import { Router } from "express";
import { asyncHandler } from "../../lib/http";
import { requirePermission as can } from "../../middleware/auth";
import { organizationController as c } from "./organization.controller";

/** Mounted behind authenticate + requireOrganization. */
export const organizationRoutes = Router();

organizationRoutes.get("/current", asyncHandler(c.get));
organizationRoutes.patch("/current", can("org:manage"), asyncHandler(c.update));
organizationRoutes.put("/current/notification-settings", can("org:manage"), asyncHandler(c.updateNotificationSettings));
organizationRoutes.get("/current/billing", can("billing:manage"), asyncHandler(c.billing));

organizationRoutes.get("/current/members", can("member:read"), asyncHandler(c.listMembers));
organizationRoutes.post("/current/invitations", can("member:manage"), asyncHandler(c.inviteMember));
organizationRoutes.delete("/current/invitations/:id", can("member:manage"), asyncHandler(c.revokeInvitation));
organizationRoutes.patch("/current/members/:id", can("member:manage"), asyncHandler(c.updateMember));
organizationRoutes.delete("/current/members/:id", can("member:manage"), asyncHandler(c.removeMember));

/** Mounted behind authenticate only (no active organization needed). */
export const platformRoutes = Router();
platformRoutes.get("/organizations", asyncHandler(c.listAll));
