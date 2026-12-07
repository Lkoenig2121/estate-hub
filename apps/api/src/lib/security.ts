import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "node:crypto";
import { env } from "../config/env";

export const SESSION_COOKIE = "eh_session";

export const hashPassword = (plain: string) => bcrypt.hash(plain, env.BCRYPT_ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/** A dummy hash used to equalize login timing when the email does not exist. */
export const DUMMY_HASH = "$2a$12$C6UzMDM.H6dfI/f/IKcEeO5Q7Y4c7yQ0b6E3nY9b1aQx2wqf6V7Ze";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

interface SessionClaims {
  sid: string; // opaque session secret; only its SHA-256 is stored
  sub: string; // user id
}

export function signSessionJwt(claims: SessionClaims, expiresAt: Date): string {
  return jwt.sign(claims, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
    issuer: "estatehub-api",
  });
}

export function verifySessionJwt(token: string): SessionClaims | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], issuer: "estatehub-api" });
    if (typeof payload === "string" || typeof payload.sid !== "string" || typeof payload.sub !== "string") return null;
    return { sid: payload.sid, sub: payload.sub };
  } catch {
    return null;
  }
}
