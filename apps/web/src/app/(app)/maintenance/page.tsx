"use client";

import Link from "next/link";
import { useState, type DragEvent } from "react";
import { Camera, Columns3, List, Plus, Wrench } from "lucide-react";
import { MAINTENANCE_BOARD_COLUMNS, MAINTENANCE_PRIORITIES, MAINTENANCE_TRANSITIONS, type MaintenanceDto, type MaintenanceStatus } from "@estatehub/types";
import { MaintenanceFormModal, MaintenanceTable } from "@/components/maintenance/maintenance-components";
import { Can, useSession } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterSelect, PageHeader, SearchInput } from "@/components/ui/misc";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/hooks/use-api";
import { useDebounce } from "@/hooks/use-debounce";
import { usePropertyOptions } from "@/hooks/use-options";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { enumLabel, formatDate, formatMoney, timeAgo } from "@/lib/format";

const COLUMN_STYLE: Record<string, string> = {
  OPEN: "border-t-brand-500",
  IN_PROGRESS: "border-t-violet-500",
  SCHEDULED: "border-t-amber-500",
  COMPLETED: "border-t-emerald-500",
};

function KanbanCard({ m, draggable }: { m: MaintenanceDto; draggable: boolean }) {
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", m.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn("rounded-lg border border-slate-200 bg-white p-3 shadow-card", draggable && "cursor-grab active:cursor-grabbing")}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={`/maintenance/${m.id}`} className="text-sm font-medium leading-snug text-slate-900 hover:text-brand-700">{m.title}</Link>
        <StatusBadge status={m.priority} />
      </div>
      <p className="mt-1 text-xs text-slate-500">{m.property.name}{m.unit ? ` · Unit ${m.unit.unitNumber}` : ""}</p>
      <div className="mt-3 flex items-center justify-between text-2xs text-slate-500">
        <span className="flex items-center gap-2">
          <span>{enumLabel(m.category)}</span>
          {m.photoCount > 0 && <span className="flex items-center gap-0.5"><Camera className="h-3 w-3" />{m.photoCount}</span>}
        </span>
        <span>{m.status === "SCHEDULED" && m.scheduledFor ? formatDate(m.scheduledFor, "short") : timeAgo(m.updatedAt)}</span>
      </div>
      {(m.assignedVendor || m.estimatedCost) && (
        <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-2xs text-slate-500">
          <span className="flex items-center gap-1 truncate"><Wrench className="h-3 w-3" />{m.assignedVendor?.name ?? "Unassigned"}</span>
          {m.estimatedCost && <span className="tabular-nums">{formatMoney(m.actualCost ?? m.estimatedCost)}</span>}
        </div>
      )}
    </div>
  );
}

function Board() {
  const toast = useToast();
  const { can } = useSession();
  const properties = usePropertyOptions();
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [creating, setCreating] = useState(false);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const debounced = useDebounce(search);
  const { data, error, reload, mutate } = useApi<MaintenanceDto[]>("/maintenance", { search: debounced, priority, propertyId, pageSize: 200 });
  const canMove = can("maintenance:write");

  const move = async (id: string, status: MaintenanceStatus) => {
    const item = data?.find((m) => m.id === id);
    if (!item || item.status === status) return;
    if (!MAINTENANCE_TRANSITIONS[item.status].includes(status)) {
      toast.error(`Cannot move from ${enumLabel(item.status)} to ${enumLabel(status)}`);
      return;
    }
    mutate((prev) => prev?.map((m) => (m.id === id ? { ...m, status } : m))); // optimistic
    try {
      await api.patch(`/maintenance/${id}`, { status });
      toast.success(`Moved to ${enumLabel(status)}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      reload();
    }
  };

  const onDrop = (status: MaintenanceStatus) => (e: DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) void move(id, status);
  };

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput value={search} onChange={setSearch} placeholder="Search requests" className="sm:max-w-xs sm:flex-1" />
        <FilterSelect label="Priority" value={priority} onChange={setPriority} options={MAINTENANCE_PRIORITIES} placeholder="All priorities" />
        <FilterSelect label="Property" value={propertyId} onChange={setPropertyId} options={properties} placeholder="All properties" />
        <div className="sm:ml-auto"><Can permission="maintenance:write"><Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New request</Button></Can></div>
      </div>
      {error && !data ? (
        <Card><ErrorState error={error} onRetry={reload} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {MAINTENANCE_BOARD_COLUMNS.map((col) => {
            const items = data?.filter((m) => m.status === col) ?? [];
            return (
              <section
                key={col}
                aria-label={`${enumLabel(col)} column`}
                onDragOver={(e) => { if (canMove) { e.preventDefault(); setDragOver(col); } }}
                onDragLeave={() => setDragOver((c) => (c === col ? null : c))}
                onDrop={onDrop(col)}
                className={cn("flex min-h-[420px] flex-col rounded-xl border border-t-4 border-slate-200 bg-slate-50/80", COLUMN_STYLE[col], dragOver === col && "bg-brand-50 ring-2 ring-brand-300")}
              >
                <header className="flex items-center justify-between px-3 py-2.5">
                  <h2 className="text-sm font-semibold text-slate-700">{enumLabel(col)}</h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">{data ? items.length : "…"}</span>
                </header>
                <div className="flex-1 space-y-2 px-3 pb-3">
                  {!data && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
                  {items.map((m) => <KanbanCard key={m.id} m={m} draggable={canMove} />)}
                  {data && !items.length && <p className="py-8 text-center text-xs text-slate-400">{canMove ? "Drop requests here" : "No requests"}</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {creating && <MaintenanceFormModal onClose={() => setCreating(false)} onSaved={reload} />}
    </>
  );
}

export default function MaintenancePage() {
  const [view, setView] = useState<"board" | "list">("board");
  return (
    <>
      <PageHeader
        title="Maintenance"
        description="Drag requests between columns to update their status. Canceled requests are available in list view."
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label="View">
            <button type="button" role="radio" aria-checked={view === "board"} onClick={() => setView("board")} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium", view === "board" ? "bg-navy-900 text-white" : "text-slate-600")}><Columns3 className="h-3.5 w-3.5" />Board</button>
            <button type="button" role="radio" aria-checked={view === "list"} onClick={() => setView("list")} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium", view === "list" ? "bg-navy-900 text-white" : "text-slate-600")}><List className="h-3.5 w-3.5" />List</button>
          </div>
        }
      />
      {view === "board" ? <Board /> : <Card><MaintenanceTable /></Card>}
    </>
  );
}
