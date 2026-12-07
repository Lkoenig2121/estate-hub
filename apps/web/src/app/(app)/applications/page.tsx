"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { APPLICATION_STATUSES, type ApplicationDto } from "@estatehub/types";
import { ApplicationFormModal } from "@/components/applications/application-form-modal";
import { Can } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterSelect, PageHeader, SearchInput, Toolbar } from "@/components/ui/misc";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { usePropertyOptions } from "@/hooks/use-options";
import { cn } from "@/lib/cn";
import { enumLabel, formatDate, formatMoney, timeAgo } from "@/lib/format";

const PIPELINE = ["SUBMITTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "APPROVED", "REJECTED"] as const;

const columns: Column<ApplicationDto>[] = [
  { key: "name", header: "Applicant", cell: (a) => <div><Link href={`/applications/${a.id}`} className="font-medium text-slate-900 hover:text-brand-700">{a.firstName} {a.lastName}</Link><p className="text-xs text-slate-500">{a.email}</p></div> },
  { key: "property", header: "Property / unit", cell: (a) => `${a.property.name}${a.unit ? ` · Unit ${a.unit.unitNumber}` : ""}` },
  { key: "income", header: "Income", align: "right", cell: (a) => <span className="tabular-nums">{formatMoney(a.monthlyIncome)}</span> },
  { key: "ratio", header: "Income / rent", align: "right", cell: (a) => (a.incomeToRentRatio ? <span className={cn("tabular-nums", a.incomeToRentRatio < 2.5 ? "text-amber-700" : "text-emerald-700")}>{a.incomeToRentRatio.toFixed(1)}×</span> : "—") },
  { key: "movein", header: "Move-in", cell: (a) => formatDate(a.desiredMoveIn) },
  { key: "submitted", header: "Submitted", cell: (a) => (a.submittedAt ? timeAgo(a.submittedAt) : "—") },
  { key: "status", header: "Status", cell: (a) => <StatusBadge status={a.status} /> },
];

export default function ApplicationsPage() {
  const list = useListState({ status: "", propertyId: "" });
  const { data, meta, error, loading, reload } = useApi<ApplicationDto[]>("/applications", list.query);
  const properties = usePropertyOptions();
  const [creating, setCreating] = useState(false);
  const counts = (meta?.statusCounts ?? {}) as Record<string, number>;

  return (
    <>
      <PageHeader
        title="Applications"
        description="Review rental applications and record decisions."
        actions={<Can permission="application:review"><Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New application</Button></Can>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {PIPELINE.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => list.setFilter("status", list.filters.status === s ? "" : s)}
            className={cn("rounded-xl border bg-white p-3 text-left shadow-card transition-colors", list.filters.status === s ? "border-navy-900 ring-1 ring-navy-900" : "border-slate-200 hover:border-slate-300")}
          >
            <p className="text-xs text-slate-500">{enumLabel(s)}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{counts[s] ?? 0}</p>
          </button>
        ))}
      </div>
      <Card>
        <Toolbar>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search applicants" className="sm:max-w-xs sm:flex-1" />
          <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={APPLICATION_STATUSES} placeholder="All statuses" />
          <FilterSelect label="Property" value={list.filters.propertyId} onChange={(v) => list.setFilter("propertyId", v)} options={properties} placeholder="All properties" />
          {list.filters.propertyId && (
            <a href={`/apply/${list.filters.propertyId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 sm:ml-auto">
              Public application form <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </Toolbar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(a) => a.id} rowHref={(a) => `/applications/${a.id}`} />
        <Pagination meta={meta} onPage={list.setPage} />
      </Card>
      {creating && <ApplicationFormModal onClose={() => setCreating(false)} onSaved={reload} />}
    </>
  );
}
