"use client";

import Link from "next/link";
import { useState } from "react";
import { LayoutGrid, List, Map, MapPinOff, Plus } from "lucide-react";
import { PROPERTY_STATUSES, PROPERTY_TYPES, type PropertySummary } from "@estatehub/types";
import { PropertyThumb } from "@/components/properties/property-thumb";
import { Can } from "@/components/providers/session-provider";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/form";
import { FilterSelect, PageHeader, SearchInput, Toolbar } from "@/components/ui/misc";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { cn } from "@/lib/cn";
import { enumLabel, formatMoney, formatPercent } from "@/lib/format";

const columns: Column<PropertySummary>[] = [
  {
    key: "name",
    header: "Property",
    cell: (p) => (
      <div className="flex items-center gap-3">
        <PropertyThumb src={p.imageUrl} alt={p.name} className="h-9 w-12 shrink-0 rounded-md" />
        <div className="min-w-0">
          <Link href={`/properties/${p.id}`} className="font-medium text-slate-900 hover:text-brand-700">{p.name}</Link>
          <p className="text-xs text-slate-500">{p.addressLine1}, {p.city}, {p.state}</p>
        </div>
      </div>
    ),
  },
  { key: "type", header: "Type", cell: (p) => enumLabel(p.type) },
  { key: "units", header: "Units", align: "right", cell: (p) => p.stats.unitCount },
  {
    key: "occupancy",
    header: "Occupancy",
    align: "right",
    cell: (p) => <span className={cn("tabular-nums", p.stats.occupancyRate < 80 && p.stats.unitCount > 0 && "text-amber-700")}>{formatPercent(p.stats.occupancyRate, 0)}</span>,
  },
  { key: "rent", header: "Monthly rent", align: "right", cell: (p) => <span className="tabular-nums text-emerald-700">{formatMoney(p.stats.monthlyRent)}</span> },
  { key: "balance", header: "Outstanding", align: "right", cell: (p) => <span className={cn("tabular-nums", Number(p.stats.outstandingBalance) > 0 && "text-red-600")}>{formatMoney(p.stats.outstandingBalance)}</span> },
  { key: "status", header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
];

function PropertyCard({ p }: { p: PropertySummary }) {
  return (
    <Link href={`/properties/${p.id}`} className="group block">
      <Card className="overflow-hidden transition-shadow group-hover:shadow-pop">
        <div className="relative">
          <PropertyThumb src={p.imageUrl} alt={p.name} className="h-40 w-full" />
          <div className="absolute left-3 top-3 flex gap-1.5">
            <Badge tone="navy" className="bg-white/95">{enumLabel(p.type)}</Badge>
            {!p.hasCoordinates && (
              <Badge tone="amber" className="bg-white/95"><MapPinOff className="h-3 w-3" /> No coordinates</Badge>
            )}
          </div>
        </div>
        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-900">{p.name}</p>
              <p className="truncate text-xs text-slate-500">{p.addressLine1}, {p.city}, {p.state}</p>
            </div>
            <StatusBadge status={p.status} />
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
            <div>
              <dt className="text-slate-500">Units</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{p.stats.unitCount}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Occupancy</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{formatPercent(p.stats.occupancyRate, 0)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Rent / mo</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-emerald-600">{formatMoney(p.stats.monthlyRent)}</dd>
            </div>
          </dl>
        </div>
      </Card>
    </Link>
  );
}

export default function PropertiesPage() {
  const [view, setView] = useState<"grid" | "table">("grid");
  const list = useListState({ type: "", status: "", includeArchived: "" }, 24);
  const { data, meta, error, loading, reload } = useApi<PropertySummary[]>("/properties", list.query);

  return (
    <>
      <PageHeader
        title="Properties"
        description="Every building and home in your portfolio."
        actions={
          <>
            <ButtonLink href="/properties/map" variant="secondary" icon={<Map className="h-4 w-4" />}>Map explorer</ButtonLink>
            <Can permission="property:write">
              <ButtonLink href="/properties/new" icon={<Plus className="h-4 w-4" />}>Add property</ButtonLink>
            </Can>
          </>
        }
      />
      <Card>
        <Toolbar>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search name, address, city, ZIP" className="sm:max-w-xs sm:flex-1" />
          <FilterSelect label="Type" value={list.filters.type} onChange={(v) => list.setFilter("type", v)} options={PROPERTY_TYPES} placeholder="All types" />
          <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={PROPERTY_STATUSES} placeholder="All statuses" />
          <div className="sm:ml-2">
            <Checkbox label="Show archived" checked={list.filters.includeArchived === "true"} onChange={(e) => list.setFilter("includeArchived", e.target.checked ? "true" : "")} />
          </div>
          <div className="ml-auto inline-flex rounded-lg border border-slate-200 p-0.5" role="radiogroup" aria-label="View">
            {(["grid", "table"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)} className={cn("rounded-md p-1.5", view === v ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-600")} aria-label={`${v} view`}>
                {v === "grid" ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
              </button>
            ))}
          </div>
        </Toolbar>
        {view === "table" ? (
          <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(p) => p.id} rowHref={(p) => `/properties/${p.id}`} />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <div className={cn("grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4", loading && data && "opacity-60")}>
            {!data && Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
            {data?.map((p) => <PropertyCard key={p.id} p={p} />)}
          </div>
        )}
        {data && data.length === 0 && view === "grid" && (
          <EmptyState title="No properties found" description="Try different filters, or add your first property." action={<Can permission="property:write"><ButtonLink href="/properties/new" size="sm">Add property</ButtonLink></Can>} />
        )}
        <Pagination meta={meta} onPage={list.setPage} />
      </Card>
    </>
  );
}
