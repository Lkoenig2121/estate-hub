import type { Request } from "express";
import type { ZodError, ZodTypeAny, z } from "zod";
import { validationError } from "../lib/errors";

export function zodDetails(error: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (details[key] ??= []).push(issue.message);
  }
  return details;
}

export function parse<S extends ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw validationError(zodDetails(result.error));
  return result.data;
}

export const parseBody = <S extends ZodTypeAny>(req: Request, schema: S): z.infer<S> => parse(schema, req.body ?? {});
export const parseQuery = <S extends ZodTypeAny>(req: Request, schema: S): z.infer<S> => parse(schema, req.query);
