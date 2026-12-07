import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env";
import { asyncHandler } from "../../lib/http";
import { authenticate } from "../../middleware/auth";
import { authController as c } from "./auth.controller";

const credentialLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? 1000 : 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, error: { code: "RATE_LIMITED", message: "Too many attempts. Try again in a few minutes." } },
});

export const authRoutes = Router();

authRoutes.post("/register", credentialLimiter, asyncHandler(c.register));
authRoutes.post("/login", credentialLimiter, asyncHandler(c.login));
authRoutes.get("/invitations/:token", asyncHandler(c.previewInvitation));
authRoutes.post("/invitations/accept", credentialLimiter, asyncHandler(c.acceptInvitation));

authRoutes.post("/logout", (req, res, next) => authenticate(req, res, () => next()), asyncHandler(c.logout));
authRoutes.get("/me", authenticate, asyncHandler(c.me));
authRoutes.post("/switch-organization", authenticate, asyncHandler(c.switchOrganization));
authRoutes.patch("/profile", authenticate, asyncHandler(c.updateProfile));
authRoutes.post("/change-password", authenticate, asyncHandler(c.changePassword));
