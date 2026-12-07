import type { ApiErrorCode, ApiResponse, ResponseMeta } from "@estatehub/types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode | "NETWORK_ERROR",
    message: string,
    public readonly details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | boolean | null | undefined | string[]>;

export function buildQuery(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
}

export interface ApiResult<T> {
  data: T;
  meta?: ResponseMeta;
}

/**
 * Calls the Express API. The session lives in an httpOnly cookie, so every
 * request is sent with credentials. Responses follow the shared envelope.
 */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<ApiResult<T>> {
  const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}${buildQuery(opts.query)}`, {
      method: opts.method ?? "GET",
      credentials: "include",
      headers: opts.body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the EstateHub API. Is the backend running on " + API_URL + "?");
  }

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    // non-JSON response
  }
  if (!payload) throw new ApiError(res.status, "INTERNAL_ERROR", `Unexpected response (${res.status})`);
  if (!payload.success) {
    throw new ApiError(res.status, payload.error.code, payload.error.message, payload.error.details);
  }
  return { data: payload.data, meta: payload.meta };
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>(path, { query, signal }).then((r) => r.data),
  list: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T[]>(path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ?? {} }).then((r) => r.data),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body: body ?? {} }).then((r) => r.data),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body: body ?? {} }).then((r) => r.data),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }).then((r) => r.data),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form }).then((r) => r.data),
};

/** Absolute URL for API-served files (images, downloads); passes external URLs through. */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith("/api/") ? `${API_URL}${path}` : path;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong";
}
