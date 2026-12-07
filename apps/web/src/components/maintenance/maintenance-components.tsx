"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUSES,
  type MaintenanceDto,
} from "@estatehub/types";
import { Can } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { usePropertyOptions, useTenantOptions, useUnitOptions, useVendorOptions } from "@/hooks/use-options";
import { api } from "@/lib/api";
import { enumLabel, formatDate, formatMoney, timeAgo } from "@/lib/format";

export function FilePicker({ files, onChange, accept = "image/jpeg,image/png,image/webp", label = "Photos", max = 5 }: { files: File[]; onChange: (f: File[]) => void; accept?: string; label?: string; max?: number }) {
  return (
    <Field label={label} hint={`Up to ${max} files${accept.includes("pdf") ? " · PDF, images, Office documents · max 20 MB each" : " · JPG, PNG or WebP"}`}>
      {(p) => (
        <div>
          <input
            {...p}
            type="file"
            multiple
            accept={accept}
            onChange={(e) => onChange(Array.from(e.target.files ?? []).slice(0, max))}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
          />
          {files.length > 0 && <p className="mt-1 text-xs text-slate-500">{files.map((f) => f.name).join(", ")}</p>}
        </div>
      )}
    </Field>
  );
}

/** Builds multipart bodies understood by the API: JSON in `data` + `files`. */
export function multipart(data: unknown, files: File[]) {
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  files.forEach((f) => form.append("files", f));
  return form;
}

export function MaintenanceFormModal({ onClose, onSaved, defaults }: { onClose: () => void; onSaved: (m: MaintenanceDto) => void; defaults?: { propertyId?: string; unitId?: string; tenantId?: string } }) {
  const toast = useToast();
  const properties = usePropertyOptions();
  const tenants = useTenantOptions();
  const vendors = useVendorOptions();
  const [v, setV] = useState({
    propertyId: defaults?.propertyId ?? "",
    unitId: defaults?.unitId ?? "",
    tenantId: defaults?.tenantId ?? "",
    title: "",
    description: "",
    category: "GENERAL",
    priority: "MEDIUM",
    assignedVendorId: "",
    scheduledFor: "",
    estimatedCost: "",
    permissionToEnter: false,
  });
  const [files, setFiles] = useState<File[]>([]);
  const units = useUnitOptions(v.propertyId);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => api.upload<MaintenanceDto>("/maintenance", multipart(v, files)));
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const saved = await run();
    if (saved) {
      toast.success("Maintenance request created");
      onSaved(saved);
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title="New maintenance request" size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="mr-form" loading={pending}>Create request</Button></>}>
      <form id="mr-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="Property" error={errors.propertyId} required>{(p) => <Select {...p} value={v.propertyId} onChange={(e) => setV((s) => ({ ...s, propertyId: e.target.value, unitId: "" }))} options={properties} placeholder="Select property" />}</Field>
          <Field label="Unit" error={errors.unitId}>{(p) => <Select {...p} value={v.unitId} onChange={set("unitId")} options={units.map(({ value, label }) => ({ value, label }))} placeholder="Common area / whole property" />}</Field>
          <Field label="Title" error={errors.title} required className="sm:col-span-2">{(p) => <Input {...p} value={v.title} onChange={set("title")} placeholder="e.g. Kitchen sink leaking" />}</Field>
          <Field label="Description" error={errors.description} required className="sm:col-span-2">{(p) => <Textarea {...p} value={v.description} onChange={set("description")} rows={3} />}</Field>
          <Field label="Category" error={errors.category}>{(p) => <Select {...p} value={v.category} onChange={set("category")} options={MAINTENANCE_CATEGORIES} />}</Field>
          <Field label="Priority" error={errors.priority}>{(p) => <Select {...p} value={v.priority} onChange={set("priority")} options={MAINTENANCE_PRIORITIES} />}</Field>
          <Field label="Reported by tenant" error={errors.tenantId}>{(p) => <Select {...p} value={v.tenantId} onChange={set("tenantId")} options={tenants} placeholder="Staff-reported" />}</Field>
          <Field label="Assign technician / vendor" error={errors.assignedVendorId}>{(p) => <Select {...p} value={v.assignedVendorId} onChange={set("assignedVendorId")} options={vendors} placeholder="Unassigned" />}</Field>
          <Field label="Scheduled for" error={errors.scheduledFor}>{(p) => <Input {...p} type="date" value={v.scheduledFor} onChange={set("scheduledFor")} />}</Field>
          <Field label="Estimated cost ($)" error={errors.estimatedCost}>{(p) => <Input {...p} inputMode="decimal" value={v.estimatedCost} onChange={set("estimatedCost")} />}</Field>
          <div className="sm:col-span-2"><Checkbox label="Permission to enter" description="Technicians may enter the unit if nobody is home." checked={v.permissionToEnter} onChange={(e) => setV((s) => ({ ...s, permissionToEnter: e.target.checked }))} /></div>
          <div className="sm:col-span-2"><FilePicker files={files} onChange={setFiles} /></div>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

export function MaintenanceTable({ propertyId, unitId, tenantId }: { propertyId?: string; unitId?: string; tenantId?: string }) {
  const list = useListState({ status: "", priority: "", propertyId: propertyId ?? "", unitId: unitId ?? "", tenantId: tenantId ?? "" }, 15);
  const { data, meta, error, loading, reload } = useApi<MaintenanceDto[]>("/maintenance", list.query);
  const [creating, setCreating] = useState(false);
  const columns: Column<MaintenanceDto>[] = [
    { key: "title", header: "Request", cell: (m) => <div><Link href={`/maintenance/${m.id}`} className="font-medium text-slate-900 hover:text-brand-700">{m.title}</Link><p className="text-xs text-slate-500">{enumLabel(m.category)}{m.unit ? ` · Unit ${m.unit.unitNumber}` : ""}</p></div> },
    { key: "priority", header: "Priority", cell: (m) => <StatusBadge status={m.priority} /> },
    { key: "vendor", header: "Assigned", cell: (m) => m.assignedVendor?.name ?? <span className="text-slate-400">Unassigned</span> },
    { key: "cost", header: "Cost", align: "right", cell: (m) => formatMoney(m.actualCost ?? m.estimatedCost) },
    { key: "date", header: "Opened", cell: (m) => timeAgo(m.createdAt) },
    { key: "status", header: "Status", cell: (m) => <StatusBadge status={m.status} /> },
  ];
  return (
    <>
      <Toolbar>
        <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search requests" className="sm:max-w-xs sm:flex-1" />
        <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={MAINTENANCE_STATUSES} placeholder="All statuses" />
        <FilterSelect label="Priority" value={list.filters.priority} onChange={(v) => list.setFilter("priority", v)} options={MAINTENANCE_PRIORITIES} placeholder="All priorities" />
        <div className="sm:ml-auto"><Can permission="maintenance:write"><Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>New request</Button></Can></div>
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(m) => m.id} rowHref={(m) => `/maintenance/${m.id}`} />
      <Pagination meta={meta} onPage={list.setPage} />
      {creating && <MaintenanceFormModal onClose={() => setCreating(false)} onSaved={reload} defaults={{ propertyId, unitId, tenantId }} />}
    </>
  );
}

export function scheduledLabel(m: MaintenanceDto) {
  return m.scheduledFor ? `Scheduled ${formatDate(m.scheduledFor)}` : null;
}
