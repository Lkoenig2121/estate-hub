/** Every API response uses one of these two envelopes. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: ResponseMeta;
}

export interface ApiFailure {
  success: false;
  error: {
    code: ApiErrorCode;
    message: string;
    /** Field-level validation messages, keyed by dotted path. */
    details?: Record<string, string[]>;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

// A type alias (not an interface) so it is assignable to Record<string, unknown>.
export type PageMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

/** Pagination plus optional endpoint-specific extras (e.g. status counts). */
export type ResponseMeta = PageMeta & Record<string, unknown>;

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "NO_ORGANIZATION"
  | "INTEGRATION_NOT_CONFIGURED"
  | "INTEGRATION_ERROR"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

/** Money travels over the wire as a decimal string (e.g. "1450.00"). */
export type Money = string;
