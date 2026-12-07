import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ApiSuccess, PageMeta, ResponseMeta } from "@estatehub/types";

/** Wraps async handlers so rejected promises reach the error middleware. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function ok<T>(res: Response, data: T, meta?: ResponseMeta, status = 200) {
  const body: ApiSuccess<T> = meta ? { success: true, data, meta } : { success: true, data };
  // Prisma Decimal implements toJSON() → string, Dates → ISO strings.
  return res.status(status).json(body);
}

export const created = <T>(res: Response, data: T) => ok(res, data, undefined, 201);

export function pageMeta(page: number, pageSize: number, total: number): PageMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export const paginate = (page: number, pageSize: number) => ({ skip: (page - 1) * pageSize, take: pageSize });
