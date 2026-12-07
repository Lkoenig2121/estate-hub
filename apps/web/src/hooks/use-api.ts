"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ResponseMeta } from "@estatehub/types";
import { ApiError, buildQuery, request } from "@/lib/api";

type Query = Parameters<typeof buildQuery>[0];

interface State<T> {
  data: T | undefined;
  meta: ResponseMeta | undefined;
  error: ApiError | Error | undefined;
  loading: boolean;
}

/**
 * Minimal data-fetching hook: GETs `path` (re-fetching when path or query
 * change), exposes loading/error state, and `reload()` after mutations.
 * Pass `null` as the path to skip the request.
 */
export function useApi<T>(path: string | null, query?: Query) {
  const key = path ? path + buildQuery(query) : null;
  const [state, setState] = useState<State<T>>({ data: undefined, meta: undefined, error: undefined, loading: Boolean(key) });
  const [nonce, setNonce] = useState(0);
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (!path) {
      setState({ data: undefined, meta: undefined, error: undefined, loading: false });
      return;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: undefined }));
    request<T>(path, { query: queryRef.current, signal: controller.signal })
      .then((res) => setState({ data: res.data, meta: res.meta, error: undefined, loading: false }))
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setState((s) => ({ ...s, error: err, loading: false }));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const mutate = useCallback((updater: (prev: T | undefined) => T | undefined) => {
    setState((s) => ({ ...s, data: updater(s.data) }));
  }, []);

  return { ...state, reload, mutate };
}

/** Wraps an async action with pending/error state for buttons and forms. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const run = useCallback(async (...args: A): Promise<R | undefined> => {
    setPending(true);
    setError(null);
    try {
      return await fnRef.current(...args);
    } catch (err) {
      setError(err as Error);
      return undefined;
    } finally {
      setPending(false);
    }
  }, []);

  return { run, pending, error, setError };
}
