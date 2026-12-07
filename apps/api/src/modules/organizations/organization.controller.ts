import type { Request, Response } from "express";
import {
  inviteMemberSchema,
  notificationSettingsSchema,
  updateMemberSchema,
  updateOrganizationSchema,
} from "@estatehub/types";
import { created, ok } from "../../lib/http";
import { forbidden } from "../../lib/errors";
import { ctxOf } from "../../middleware/auth";
import { parseBody } from "../../middleware/validate";
import { invitationService } from "./invitation.service";
import { organizationService as service } from "./organization.service";

export const organizationController = {
  async get(req: Request, res: Response) {
    return ok(res, await service.get(ctxOf(req)));
  },
  async update(req: Request, res: Response) {
    return ok(res, await service.update(ctxOf(req), parseBody(req, updateOrganizationSchema)));
  },
  async updateNotificationSettings(req: Request, res: Response) {
    return ok(res, await service.updateNotificationSettings(ctxOf(req), parseBody(req, notificationSettingsSchema)));
  },
  async billing(req: Request, res: Response) {
    return ok(res, service.billing(await service.get(ctxOf(req))));
  },
  async listMembers(req: Request, res: Response) {
    return ok(res, await service.listMembers(ctxOf(req)));
  },
  async inviteMember(req: Request, res: Response) {
    return created(res, await service.inviteMember(ctxOf(req), parseBody(req, inviteMemberSchema)));
  },
  async updateMember(req: Request, res: Response) {
    return ok(res, await service.updateMember(ctxOf(req), req.params.id, parseBody(req, updateMemberSchema)));
  },
  async removeMember(req: Request, res: Response) {
    await service.removeMember(ctxOf(req), req.params.id);
    return ok(res, { removed: true });
  },
  async revokeInvitation(req: Request, res: Response) {
    await invitationService.revoke(ctxOf(req), req.params.id);
    return ok(res, { revoked: true });
  },
  async listAll(req: Request, res: Response) {
    if (!req.auth?.isSuperAdmin) throw forbidden("Super Admin access required");
    return ok(res, await service.listAll());
  },
};
