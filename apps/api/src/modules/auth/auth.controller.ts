import type { CookieOptions, Request, Response } from "express";
import {
  acceptInvitationSchema,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  switchOrganizationSchema,
  updateProfileSchema,
} from "@estatehub/types";
import { isProduction } from "../../config/env";
import { created, ok } from "../../lib/http";
import { unauthenticated } from "../../lib/errors";
import { SESSION_COOKIE } from "../../lib/security";
import { parseBody } from "../../middleware/validate";
import { invitationService } from "../organizations/invitation.service";
import { authService, type IssuedSession, type RequestMeta } from "./auth.service";

const meta = (req: Request): RequestMeta => ({
  ipAddress: req.ip ?? null,
  userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
});

const cookieOptions = (expires?: Date): CookieOptions => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/",
  ...(expires ? { expires } : {}),
});

async function respondWithSession(res: Response, issued: IssuedSession, status = 200) {
  res.cookie(SESSION_COOKIE, issued.token, cookieOptions(issued.expiresAt));
  const info = await authService.sessionInfo(issued);
  // `token` is also returned for non-browser API clients (Authorization: Bearer).
  const body = { ...info, token: issued.token };
  return status === 201 ? created(res, body) : ok(res, body);
}

const requireAuth = (req: Request) => {
  if (!req.auth) throw unauthenticated();
  return req.auth;
};

export const authController = {
  async register(req: Request, res: Response) {
    const input = parseBody(req, registerSchema);
    const issued = await authService.register(input, meta(req));
    return respondWithSession(res, issued, 201);
  },

  async login(req: Request, res: Response) {
    const input = parseBody(req, loginSchema);
    const issued = await authService.login(input, meta(req));
    return respondWithSession(res, issued);
  },

  async logout(req: Request, res: Response) {
    if (req.auth) await authService.logout(req.auth.sessionId);
    res.clearCookie(SESSION_COOKIE, cookieOptions());
    return ok(res, { signedOut: true });
  },

  async me(req: Request, res: Response) {
    return ok(res, await authService.sessionInfo(requireAuth(req)));
  },

  async switchOrganization(req: Request, res: Response) {
    const { organizationId } = parseBody(req, switchOrganizationSchema);
    return ok(res, await authService.switchOrganization(requireAuth(req), organizationId));
  },

  async updateProfile(req: Request, res: Response) {
    const auth = requireAuth(req);
    await authService.updateProfile(auth.userId, parseBody(req, updateProfileSchema));
    return ok(res, await authService.sessionInfo(auth));
  },

  async changePassword(req: Request, res: Response) {
    const { currentPassword, newPassword } = parseBody(req, changePasswordSchema);
    await authService.changePassword(requireAuth(req), currentPassword, newPassword);
    return ok(res, { changed: true });
  },

  async previewInvitation(req: Request, res: Response) {
    return ok(res, await invitationService.preview(String(req.params.token)));
  },

  async acceptInvitation(req: Request, res: Response) {
    const input = parseBody(req, acceptInvitationSchema);
    const issued = await invitationService.accept(input, meta(req));
    return respondWithSession(res, issued);
  },
};
