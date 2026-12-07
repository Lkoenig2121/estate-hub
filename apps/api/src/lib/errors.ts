import type { ApiErrorCode } from "@estatehub/types";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: Record<string, string[]>) =>
  new AppError(400, "BAD_REQUEST", message, details);
export const validationError = (details: Record<string, string[]>, message = "Some fields are invalid") =>
  new AppError(422, "VALIDATION_ERROR", message, details);
export const unauthenticated = (message = "Please sign in to continue") =>
  new AppError(401, "UNAUTHENTICATED", message);
export const forbidden = (message = "You do not have permission to perform this action") =>
  new AppError(403, "FORBIDDEN", message);
export const notFound = (entity = "Resource") => new AppError(404, "NOT_FOUND", `${entity} not found`);
export const conflict = (message: string) => new AppError(409, "CONFLICT", message);
export const notConfigured = (message: string) => new AppError(503, "INTEGRATION_NOT_CONFIGURED", message);
export const integrationError = (message: string) => new AppError(502, "INTEGRATION_ERROR", message);
