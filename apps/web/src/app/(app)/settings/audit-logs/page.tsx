"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Lock } from "lucide-react";
import type { AuditLogDto } from "@estatehub/types";
import { Card, CardHeader } from "@/components/ui/card";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { formatDateTime } from "@/lib/format";

export default function AuditLogsPage() {
  const list = useListState({ entityType: "" }, 50);
  const { data, meta, error, loading, reload } = useApi<AuditLogDto[]>("/audit-logs", list.query);
  const [open, setOpen] = useState<string | null>(null);
  const entityTypes = (meta?.entityTypes as string[] | undefined) ?? [];

  return (
    <Card>
      <CardHeader title="Audit log" description={<span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Append-only: records cannot be edited or deleted, enforced by the database.</span>} />
      <Toolbar>
        <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search actions or summaries" className="sm:max-w-sm sm:flex-1" />
        <FilterSelect label="Entity" value={list.filters.entityType} onChange={(v) => list.setFilter("entityType", v)} options={entityTypes.map((e) => ({ value: e, label: e }))} placeholder="All entities" />
      </Toolbar>
      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingBlock />
      ) : data.length === 0 ? (
        <EmptyState title="No audit entries" />
      ) : (
        <div className="overflow-x-auto">
          <table className={`min-w-full divide-y divide-slate-100 text-sm ${loading ? "opacity-60" : ""}`}>
            <thead>
              <tr className="bg-slate-50/80 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="w-8 px-4 py-2.5" />
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Actor</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row) => (
                <Fragment key={row.id}>
                  <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(open === row.id ? null : row.id)}>
                    <td className="px-4 py-2.5 text-slate-400">{open === row.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{formatDateTime(row.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">{row.actor ? row.actor.name : <span className="text-slate-400">System</span>}</td>
                    <td className="whitespace-nowrap px-4 py-2.5"><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{row.action}</code></td>
                    <td className="px-4 py-2.5 text-slate-700">{row.summary}</td>
                  </tr>
                  {open === row.id && (
                    <tr className="bg-slate-50/60">
                      <td />
                      <td colSpan={4} className="px-4 py-3 text-xs text-slate-600">
                        <div className="grid gap-1 sm:grid-cols-3">
                          <p><span className="text-slate-400">Entity:</span> {row.entityType} {row.entityId && <code>{row.entityId}</code>}</p>
                          <p><span className="text-slate-400">Actor email:</span> {row.actor?.email ?? "—"}</p>
                          <p><span className="text-slate-400">IP:</span> {row.ipAddress ?? "—"}</p>
                        </div>
                        {row.metadata && <pre className="mt-2 overflow-x-auto rounded-md bg-white p-2 ring-1 ring-slate-200">{JSON.stringify(row.metadata, null, 2)}</pre>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination meta={meta} onPage={list.setPage} />
    </Card>
  );
}
