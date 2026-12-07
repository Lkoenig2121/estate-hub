"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { WORK_ORDER_STATUSES, WORK_ORDER_TRANSITIONS, type VendorDto, type WorkOrderDto } from "@estatehub/types";
import { Can, useSession } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { useVendorOptions } from "@/hooks/use-options";
import { api } from "@/lib/api";
import { formatDate, formatMoney, todayIso } from "@/lib/format";

export function WorkOrderFormModal({ maintenanceRequestId, workOrder, onClose, onSaved }: { maintenanceRequestId?: string; workOrder?: WorkOrderDto; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const vendors = useVendorOptions();
  const [v, setV] = useState({
    vendorId: workOrder?.vendor?.id ?? "",
    description: workOrder?.description ?? "",
    status: workOrder?.status ?? "ISSUED",
    scheduledDate: workOrder?.scheduledDate?.slice(0, 10) ?? "",
    estimatedCost: workOrder?.estimatedCost ?? "",
    actualCost: workOrder?.actualCost ?? "",
    completedDate: workOrder?.completedDate?.slice(0, 10) ?? "",
    notes: workOrder?.notes ?? "",
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const statusOptions = workOrder ? [workOrder.status, ...WORK_ORDER_TRANSITIONS[workOrder.status]] : ["DRAFT", "ISSUED"];
  const { run, pending, error } = useAction(() =>
    workOrder
      ? api.patch(`/work-orders/${workOrder.id}`, v)
      : api.post("/work-orders", { maintenanceRequestId, vendorId: v.vendorId, description: v.description, status: v.status, scheduledDate: v.scheduledDate, estimatedCost: v.estimatedCost, notes: v.notes }),
  );
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success(workOrder ? "Work order updated" : "Work order issued");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={workOrder ? `Work order ${workOrder.number}` : "Issue work order"} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="wo-form" loading={pending}>Save</Button></>}>
      <form id="wo-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="Vendor / technician" error={errors.vendorId}>{(p) => <Select {...p} value={v.vendorId} onChange={set("vendorId")} options={vendors} placeholder="Unassigned" />}</Field>
          <Field label="Status" error={errors.status}>{(p) => <Select {...p} value={v.status} onChange={set("status")} options={statusOptions} />}</Field>
          <Field label="Scope of work" error={errors.description} required className="sm:col-span-2">{(p) => <Textarea {...p} value={v.description} onChange={set("description")} rows={3} />}</Field>
          <Field label="Scheduled date" error={errors.scheduledDate}>{(p) => <Input {...p} type="date" value={v.scheduledDate} onChange={set("scheduledDate")} />}</Field>
          <Field label="Estimated cost ($)" error={errors.estimatedCost}>{(p) => <Input {...p} inputMode="decimal" value={v.estimatedCost} onChange={set("estimatedCost")} />}</Field>
          {workOrder && (
            <>
              <Field label="Actual cost ($)" error={errors.actualCost} hint="Booked as an expense when completed">{(p) => <Input {...p} inputMode="decimal" value={v.actualCost} onChange={set("actualCost")} />}</Field>
              <Field label="Completion date" error={errors.completedDate}>{(p) => <Input {...p} type="date" max={todayIso()} value={v.completedDate} onChange={set("completedDate")} />}</Field>
            </>
          )}
          <Field label="Notes" error={errors.notes} className="sm:col-span-2">{(p) => <Textarea {...p} value={v.notes} onChange={set("notes")} rows={2} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

export function WorkOrdersTable({ maintenanceRequestId, onChanged }: { maintenanceRequestId?: string; onChanged?: () => void }) {
  const list = useListState({ status: "", vendorId: "", maintenanceRequestId: maintenanceRequestId ?? "" }, 25);
  const { data, meta, error, loading, reload } = useApi<WorkOrderDto[]>("/work-orders", list.query);
  const vendors = useVendorOptions();
  const { can } = useSession();
  const [editing, setEditing] = useState<WorkOrderDto | "new" | null>(null);
  const columns: Column<WorkOrderDto>[] = [
    { key: "number", header: "Work order", cell: (w) => <div><p className="font-medium text-slate-900">{w.number}</p><p className="max-w-[280px] truncate text-xs text-slate-500">{w.description}</p></div> },
    ...(maintenanceRequestId ? [] : [{ key: "request", header: "Request", cell: (w: WorkOrderDto) => <div><Link href={`/maintenance/${w.maintenanceRequest.id}`} className="hover:text-brand-700">{w.maintenanceRequest.title}</Link><p className="text-xs text-slate-500">{w.property.name}{w.unit ? ` · ${w.unit.unitNumber}` : ""}</p></div> }]),
    { key: "vendor", header: "Vendor", cell: (w) => w.vendor?.name ?? <span className="text-slate-400">Unassigned</span> },
    { key: "scheduled", header: "Scheduled", cell: (w) => formatDate(w.scheduledDate) },
    { key: "cost", header: "Est. / actual", align: "right", cell: (w) => <span className="tabular-nums">{formatMoney(w.estimatedCost)} / {formatMoney(w.actualCost)}</span> },
    { key: "status", header: "Status", cell: (w) => <StatusBadge status={w.status} /> },
    { key: "a", header: <span className="sr-only">Actions</span>, align: "right", cell: (w) => can("maintenance:write") && <Button size="sm" variant="ghost" onClick={() => setEditing(w)}>Update</Button> },
  ];
  const refresh = () => { reload(); onChanged?.(); };
  return (
    <>
      <Toolbar>
        {!maintenanceRequestId && <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search work orders" className="sm:max-w-xs sm:flex-1" />}
        <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={WORK_ORDER_STATUSES} placeholder="All statuses" />
        {!maintenanceRequestId && <FilterSelect label="Vendor" value={list.filters.vendorId} onChange={(v) => list.setFilter("vendorId", v)} options={vendors} placeholder="All vendors" />}
        {maintenanceRequestId && <div className="sm:ml-auto"><Can permission="maintenance:write"><Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>Issue work order</Button></Can></div>}
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(w) => w.id} />
      <Pagination meta={meta} onPage={list.setPage} />
      {editing && <WorkOrderFormModal maintenanceRequestId={maintenanceRequestId} workOrder={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </>
  );
}

export function VendorFormModal({ vendor, onClose, onSaved }: { vendor?: VendorDto; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ name: vendor?.name ?? "", company: vendor?.company ?? "", trade: vendor?.trade ?? "", email: vendor?.email ?? "", phone: vendor?.phone ?? "", hourlyRate: vendor?.hourlyRate ?? "", notes: vendor?.notes ?? "", isActive: vendor?.isActive ?? true });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => (vendor ? api.patch(`/vendors/${vendor.id}`, v) : api.post("/vendors", v)));
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success(vendor ? "Vendor updated" : "Vendor added");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={vendor ? "Edit vendor" : "Add vendor"} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="vendor-form" loading={pending}>Save</Button></>}>
      <form id="vendor-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="Name" error={errors.name} required>{(p) => <Input {...p} value={v.name} onChange={set("name")} />}</Field>
          <Field label="Trade" error={errors.trade} required>{(p) => <Input {...p} value={v.trade} onChange={set("trade")} placeholder="Plumbing, HVAC…" />}</Field>
          <Field label="Company" error={errors.company}>{(p) => <Input {...p} value={v.company} onChange={set("company")} />}</Field>
          <Field label="Hourly rate ($)" error={errors.hourlyRate}>{(p) => <Input {...p} inputMode="decimal" value={v.hourlyRate} onChange={set("hourlyRate")} />}</Field>
          <Field label="Email" error={errors.email}>{(p) => <Input {...p} type="email" value={v.email} onChange={set("email")} />}</Field>
          <Field label="Phone" error={errors.phone}>{(p) => <Input {...p} type="tel" value={v.phone} onChange={set("phone")} />}</Field>
          <Field label="Notes" error={errors.notes} className="sm:col-span-2">{(p) => <Textarea {...p} value={v.notes} onChange={set("notes")} rows={2} />}</Field>
          <div className="sm:col-span-2"><Checkbox label="Active" checked={v.isActive} onChange={(e) => setV((s) => ({ ...s, isActive: e.target.checked }))} /></div>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}
