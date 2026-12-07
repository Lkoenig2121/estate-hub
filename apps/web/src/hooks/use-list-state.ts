"use client";

import { useState } from "react";
import { useDebounce } from "./use-debounce";

/** Common state for filterable, paginated list pages. */
export function useListState<F extends Record<string, string>>(initialFilters: F, pageSize = 25) {
  const [search, setSearchRaw] = useState("");
  const [filters, setFilters] = useState<F>(initialFilters);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search);

  return {
    search,
    setSearch: (v: string) => {
      setSearchRaw(v);
      setPage(1);
    },
    filters,
    setFilter: (key: keyof F, value: string) => {
      setFilters((f) => ({ ...f, [key]: value }));
      setPage(1);
    },
    page,
    setPage,
    query: { ...filters, search: debouncedSearch, page, pageSize },
  };
}
