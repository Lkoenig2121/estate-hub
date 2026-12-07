import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@estatehub/database";
import type { ApiFailure } from "@estatehub/types";
import multer from "multer";
import { ZodError } from "zod";
import { isProduction } from "../config/env";
import { AppError } from "../lib/errors";
import { zodDetails } from "./validate";

export function notFoundHandler(req: Request, res: Response) {
  const body: ApiFailure = {
    success: false,
    error: { code: "NOT_FOUND", message: `Route ${req.method} ${req.path} not found` },
  };
  res.status(404).json(body);
}

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return new AppError(422, "VALIDATION_ERROR", "Some fields are invalid", zodDetails(err));
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return new AppError(413, "PAYLOAD_TOO_LARGE", "File is too large");
    return new AppError(400, "BAD_REQUEST", err.message);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      const target = (err.meta?.target as string[] | string | undefined) ?? "field";
      return new AppError(409, "CONFLICT", `A record with this ${Array.isArray(target) ? target.join(", ") : target} already exists`);
    }
    if (err.code === "P2025") return new AppError(404, "NOT_FOUND", "Record not found");
    if (err.code === "P2003") return new AppError(400, "BAD_REQUEST", "A referenced record does not exist");
  }
  if (typeof err === "object" && err && "type" in err && (err as { type: string }).type === "entity.parse.failed") {
    return new AppError(400, "BAD_REQUEST", "Malformed JSON body");
  }
  if (typeof err === "object" && err && "type" in err && (err as { type: string }).type === "entity.too.large") {
    return new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
  return new AppError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
}

 
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const appError = toAppError(err);
  if (appError.code === "INTERNAL_ERROR" || appError.code === "INTEGRATION_ERROR") {
    console.error(`[api] ${req.method} ${req.originalUrl} failed:`, err);
  }
  const body: ApiFailure = {
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
    },
  };
  if (!isProduction && appError.status >= 500 && err instanceof Error) {
    (body.error as Record<string, unknown>).debug = err.message;
  }
  res.status(appError.status).json(body);
}
