"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { UNIT_STATUSES, type UnitDto } from "@estatehub/types";
import { Can } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { formatDate, formatMoney } from "@/lib/format";
import { UnitFormModal } from "./unit-form-modal";

/** Units table, optionally limited to one property (used on /units and the property Units tab). */
export function UnitsPanel({ propertyId, initialStatus = "" }: { propertyId?: string; initialStatus?: string }) {
  const list = useListState({ status: initialStatus, propertyId: propertyId ?? "" }, 25);
  const { data, meta, error, loading, reload } = useApi<UnitDto[]>("/units", list.query);
  const [creating, setCreating] = useState(false);

  const columns: Column<UnitDto>[] = [
    {
      key: "unit",
      header: "Unit",
      cell: (u) => (
        <div>
          <Link href={`/units/${u.id}`} className="font-medium text-slate-900 hover:text-brand-700">Unit {u.unitNumber}</Link>
          {!propertyId && <p className="text-xs text-slate-500">{u.property.name}</p>}
        </div>
      ),
    },
    { key: "layout", header: "Layout", cell: (u) => (u.bedrooms ? `${u.bedrooms} bd · ${u.bathrooms} ba` : `${u.bathrooms} ba`) },
    { key: "sqft", header: "Sq ft", align: "right", cell: (u) => u.squareFeet?.toLocaleString() ?? "—" },
    { key: "rent", header: "Rent", align: "right", cell: (u) => <span className="tabular-nums">{formatMoney(u.currentLease?.monthlyRent ?? u.marketRent)}</span> },
    { key: "deposit", header: "Deposit", align: "right", cell: (u) => <span className="tabular-nums">{formatMoney(u.securityDeposit)}</span> },
    {
      key: "tenant",
      header: "Current tenant",
      cell: (u) =>
        u.currentLease ? (
          <span>
            {u.currentLease.tenants.map((t, i) => (
              <span key={t.id}>{i > 0 && ", "}<Link href={`/tenants/${t.id}`} className="hover:text-brand-700">{t.name}</Link></span>
            ))}
          </span>
        ) : (
          <span className="text-slate-400">{u.availableFrom ? `Available ${formatDate(u.availableFrom)}` : "—"}</span>
        ),
    },
    { key: "lease", header: "Lease ends", cell: (u) => (u.currentLease ? <Link href={`/leases/${u.currentLease.id}`} className="hover:text-brand-700">{formatDate(u.currentLease.endDate)}</Link> : "—") },
    { key: "status", header: "Status", cell: (u) => <StatusBadge status={u.archivedAt ? "ARCHIVED" : u.status} /> },
  ];

  return (
    <>
      <Toolbar>
        <SearchInput value={list.search} onChange={list.setSearch} placeholder={propertyId ? "Search unit number" : "Search unit or property"} className="sm:max-w-xs sm:flex-1" />
        <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={UNIT_STATUSES} placeholder="All statuses" />
        <div className="sm:ml-auto">
          <Can permission="unit:write">
            <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>Add unit</Button>
          </Can>
        </div>
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(u) => u.id} rowHref={(u) => `/units/${u.id}`} />
      <Pagination meta={meta} onPage={list.setPage} />
      {creating && <UnitFormModal open onClose={() => setCreating(false)} onSaved={reload} propertyId={propertyId} />}
    </>
  );
}
