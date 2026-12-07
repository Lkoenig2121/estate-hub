"use client";

import type { Ref, UnitDto, VendorDto } from "@estatehub/types";
import { useApi } from "./use-api";

/** Select-box options backed by lightweight API endpoints. */
export function usePropertyOptions() {
  const { data } = useApi<Ref[]>("/properties/options");
  return (data ?? []).map((p) => ({ value: p.id, label: p.name }));
}

export function useTenantOptions() {
  const { data } = useApi<(Ref & { email: string })[]>("/tenants/options");
  return (data ?? []).map((t) => ({ value: t.id, label: `${t.name} · ${t.email}` }));
}

export function useUnitOptions(propertyId: string | null | undefined, opts: { vacantOnly?: boolean } = {}) {
  const { data } = useApi<UnitDto[]>(propertyId ? "/units" : null, { propertyId: propertyId ?? undefined, pageSize: 200 });
  return (data ?? [])
    .filter((u) => !opts.vacantOnly || !u.currentLease)
    .map((u) => ({ value: u.id, label: `Unit ${u.unitNumber}${u.currentLease ? " (leased)" : ""}`, unit: u }));
}

export function useVendorOptions() {
  const { data } = useApi<VendorDto[]>("/vendors");
  return (data ?? []).map((v) => ({ value: v.id, label: `${v.name} · ${v.trade}` }));
}
