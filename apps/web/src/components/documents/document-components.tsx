"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Download, Eye, FileText, Image as ImageIcon, Upload } from "lucide-react";
import { DOCUMENT_CATEGORIES, DOCUMENT_VISIBILITIES, type DocumentDto } from "@estatehub/types";
import { FilePicker } from "@/components/maintenance/maintenance-components";
import { Can } from "@/components/providers/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { usePropertyOptions, useTenantOptions } from "@/hooks/use-options";
import { API_URL, api } from "@/lib/api";
import { enumLabel, formatBytes, formatDate } from "@/lib/format";

export interface DocumentLinks {
  propertyId?: string;
  unitId?: string;
  tenantId?: string;
  leaseId?: string;
  applicationId?: string;
  maintenanceRequestId?: string;
  workOrderId?: string;
}

export const downloadUrl = (d: DocumentDto, inline = false) => `${API_URL}${d.downloadPath}${inline ? "?inline=1" : ""}`;

export function DocIcon({ mime }: { mime: string }) {
  return mime.startsWith("image/") ? <ImageIcon className="h-4 w-4 text-violet-500" /> : <FileText className="h-4 w-4 text-slate-400" />;
}

export function UploadDocumentModal({ onClose, onSaved, links, defaultCategory = "OTHER" }: { onClose: () => void; onSaved: () => void; links?: DocumentLinks; defaultCategory?: string }) {
  const toast = useToast();
  const properties = usePropertyOptions();
  const tenants = useTenantOptions();
  const [v, setV] = useState({ name: "", description: "", category: defaultCategory, visibility: "INTERNAL", propertyId: links?.propertyId ?? "", tenantId: links?.tenantId ?? "", expiresAt: "" });
  const [files, setFiles] = useState<File[]>([]);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => {
    const form = new FormData();
    Object.entries({ ...links, ...v }).forEach(([k, val]) => val && form.set(k, String(val)));
    files.forEach((f) => form.append("files", f));
    return api.upload<DocumentDto[]>("/documents", form);
  });
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success(files.length > 1 ? `${files.length} documents uploaded` : "Document uploaded");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title="Upload documents" size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="doc-form" loading={pending} disabled={!files.length}>Upload</Button></>}>
      <form id="doc-form" onSubmit={submit} className="space-y-4" noValidate>
        <FilePicker files={files} onChange={setFiles} accept="application/pdf,image/jpeg,image/png,image/webp,text/plain,.doc,.docx,.xls,.xlsx" label="Files" />
        <FormGrid>
          {files.length <= 1 && <Field label="Display name" error={errors.name} hint="Defaults to the file name">{(p) => <Input {...p} value={v.name} onChange={set("name")} />}</Field>}
          <Field label="Category" error={errors.category} required>{(p) => <Select {...p} value={v.category} onChange={set("category")} options={DOCUMENT_CATEGORIES} />}</Field>
          <Field label="Visibility" error={errors.visibility} hint="Tenant-visible documents appear in the linked tenant's portal.">
            {(p) => <Select {...p} value={v.visibility} onChange={set("visibility")} options={DOCUMENT_VISIBILITIES.map((x) => ({ value: x, label: x === "TENANT" ? "Shared with tenant" : "Internal (staff only)" }))} />}
          </Field>
          {!links?.propertyId && !links?.leaseId && !links?.maintenanceRequestId && (
            <Field label="Property" error={errors.propertyId}>{(p) => <Select {...p} value={v.propertyId} onChange={set("propertyId")} options={properties} placeholder="Organization-wide" />}</Field>
          )}
          {!links?.tenantId && <Field label="Tenant" error={errors.tenantId}>{(p) => <Select {...p} value={v.tenantId} onChange={set("tenantId")} options={tenants} placeholder="None" />}</Field>}
          <Field label="Expires" error={errors.expiresAt} hint="e.g. insurance policy end">{(p) => <Input {...p} type="date" value={v.expiresAt} onChange={set("expiresAt")} />}</Field>
          <Field label="Description" error={errors.description} className="sm:col-span-2">{(p) => <Textarea {...p} value={v.description} onChange={set("description")} rows={2} />}</Field>
        </FormGrid>
        <FormError error={Object.keys(errors).length ? null : error} />
      </form>
    </Modal>
  );
}

/** Document list with filters and upload, optionally scoped to linked records. */
export function DocumentsPanel({ links, compact }: { links?: DocumentLinks; compact?: boolean }) {
  const list = useListState({ category: "", ...Object.fromEntries(Object.entries(links ?? {}).filter(([k]) => ["propertyId", "unitId", "tenantId", "leaseId", "maintenanceRequestId", "applicationId"].includes(k))) } as Record<string, string>, compact ? 10 : 25);
  const { data, meta, error, loading, reload } = useApi<DocumentDto[]>("/documents", list.query);
  const [uploading, setUploading] = useState(false);
  const columns: Column<DocumentDto>[] = [
    {
      key: "name",
      header: "Document",
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <DocIcon mime={d.mimeType} />
          <div className="min-w-0">
            <Link href={`/documents/${d.id}`} className="block max-w-[340px] truncate font-medium text-slate-900 hover:text-brand-700">{d.name}</Link>
            <p className="text-xs text-slate-500">{formatBytes(d.sizeBytes)} · {d.uploadedBy ?? "System"}</p>
          </div>
        </div>
      ),
    },
    { key: "category", header: "Category", cell: (d) => enumLabel(d.category) },
    ...(compact ? [] : [{ key: "linked", header: "Linked to", cell: (d: DocumentDto) => [d.property?.name, d.unit && `Unit ${d.unit.unitNumber}`, d.tenant?.name].filter(Boolean).join(" · ") || "Organization" }]),
    { key: "visibility", header: "Visibility", cell: (d) => <Badge tone={d.visibility === "TENANT" ? "blue" : "gray"}>{d.visibility === "TENANT" ? "Tenant" : "Internal"}</Badge> },
    { key: "date", header: "Uploaded", cell: (d) => formatDate(d.createdAt) },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (d) => (
        <div className="flex justify-end gap-1">
          <a href={downloadUrl(d, true)} target="_blank" rel="noreferrer" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Preview ${d.name}`}><Eye className="h-4 w-4" /></a>
          <a href={downloadUrl(d)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Download ${d.name}`}><Download className="h-4 w-4" /></a>
        </div>
      ),
    },
  ];
  return (
    <>
      <Toolbar>
        <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search documents" className="sm:max-w-xs sm:flex-1" />
        <FilterSelect label="Category" value={list.filters.category} onChange={(v) => list.setFilter("category", v)} options={DOCUMENT_CATEGORIES} placeholder="All categories" />
        <div className="sm:ml-auto"><Can permission="document:write"><Button size="sm" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => setUploading(true)}>Upload</Button></Can></div>
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(d) => d.id} rowHref={(d) => `/documents/${d.id}`} />
      <Pagination meta={meta} onPage={list.setPage} />
      {uploading && <UploadDocumentModal onClose={() => setUploading(false)} onSaved={reload} links={links} />}
    </>
  );
}
