"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { Download, Pencil, Trash2 } from "lucide-react";
import { DOCUMENT_CATEGORIES, type DocumentDto } from "@estatehub/types";
import { downloadUrl } from "@/components/documents/document-components";
import { useSession } from "@/components/providers/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { AsyncContent } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { enumLabel, formatBytes, formatDate, formatDateTime } from "@/lib/format";

export default function DocumentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const { can } = useSession();
  const state = useApi<DocumentDto>(`/documents/${id}`);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [v, setV] = useState({ name: "", description: "", category: "OTHER", visibility: "INTERNAL", expiresAt: "" });
  const save = useAction(() => api.patch(`/documents/${id}`, v));

  return (
    <AsyncContent state={state}>
      {(d) => {
        const previewable = d.mimeType === "application/pdf" || d.mimeType.startsWith("image/") || d.mimeType === "text/plain";
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: "Documents", href: "/documents" }, { label: d.name }]}
              title={d.name}
              description={`${enumLabel(d.category)} · ${formatBytes(d.sizeBytes)} · uploaded ${formatDateTime(d.createdAt)}${d.uploadedBy ? ` by ${d.uploadedBy}` : ""}`}
              actions={
                <>
                  <a href={downloadUrl(d)} className="inline-flex h-9 items-center gap-2 rounded-lg bg-navy-900 px-3.5 text-sm font-medium text-white hover:bg-navy-800"><Download className="h-4 w-4" />Download</a>
                  {can("document:write") && <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => { setV({ name: d.name, description: d.description ?? "", category: d.category, visibility: d.visibility, expiresAt: d.expiresAt?.slice(0, 10) ?? "" }); setEditing(true); }}>Edit</Button>}
                  {can("document:delete") && <Button variant="secondary" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(true)}>Delete</Button>}
                </>
              }
            />
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="overflow-hidden lg:col-span-2">
                {previewable ? (
                  d.mimeType.startsWith("image/") ? (
                    <img src={downloadUrl(d, true)} alt={d.name} className="max-h-[720px] w-full bg-slate-50 object-contain" />
                  ) : (
                    <iframe src={downloadUrl(d, true)} title={d.name} className="h-[720px] w-full bg-slate-50" />
                  )
                ) : (
                  <CardBody><p className="py-16 text-center text-sm text-slate-500">Preview is not available for this file type. Download it to view.</p></CardBody>
                )}
              </Card>
              <Card>
                <CardHeader title="Details" />
                <CardBody>
                  <DescriptionList
                    columns={1}
                    items={[
                      { label: "Category", value: enumLabel(d.category) },
                      { label: "Visibility", value: <Badge tone={d.visibility === "TENANT" ? "blue" : "gray"}>{d.visibility === "TENANT" ? "Shared with tenant" : "Internal"}</Badge> },
                      { label: "Property", value: d.property ? <Link href={`/properties/${d.property.id}`} className="text-brand-700 hover:underline">{d.property.name}</Link> : "Organization-wide" },
                      { label: "Unit", value: d.unit ? <Link href={`/units/${d.unit.id}`} className="text-brand-700 hover:underline">Unit {d.unit.unitNumber}</Link> : "—" },
                      { label: "Tenant", value: d.tenant ? <Link href={`/tenants/${d.tenant.id}`} className="text-brand-700 hover:underline">{d.tenant.name}</Link> : "—" },
                      { label: "Lease", value: d.leaseId ? <Link href={`/leases/${d.leaseId}`} className="text-brand-700 hover:underline">Open lease</Link> : "—" },
                      { label: "Maintenance", value: d.maintenanceRequestId ? <Link href={`/maintenance/${d.maintenanceRequestId}`} className="text-brand-700 hover:underline">Open request</Link> : "—" },
                      { label: "Application", value: d.applicationId ? <Link href={`/applications/${d.applicationId}`} className="text-brand-700 hover:underline">Open application</Link> : "—" },
                      { label: "Expires", value: formatDate(d.expiresAt) },
                      { label: "File type", value: d.mimeType },
                      { label: "Description", value: d.description ?? "—" },
                    ]}
                  />
                </CardBody>
              </Card>
            </div>
            <Modal open={editing} onClose={() => setEditing(false)} title="Edit document" footer={<><Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button><Button loading={save.pending} onClick={async () => { if (await save.run()) { toast.success("Document updated"); setEditing(false); state.reload(); } }}>Save</Button></>}>
              <div className="space-y-4">
                <Field label="Name" required>{(p) => <Input {...p} value={v.name} onChange={(e) => setV((s) => ({ ...s, name: e.target.value }))} />}</Field>
                <Field label="Category">{(p) => <Select {...p} value={v.category} onChange={(e) => setV((s) => ({ ...s, category: e.target.value }))} options={DOCUMENT_CATEGORIES} />}</Field>
                <Field label="Visibility" hint="Shared documents appear in the linked tenant's portal.">{(p) => <Select {...p} value={v.visibility} onChange={(e) => setV((s) => ({ ...s, visibility: e.target.value }))} options={[{ value: "INTERNAL", label: "Internal (staff only)" }, { value: "TENANT", label: "Shared with tenant" }]} />}</Field>
                <Field label="Expires">{(p) => <Input {...p} type="date" value={v.expiresAt} onChange={(e) => setV((s) => ({ ...s, expiresAt: e.target.value }))} />}</Field>
                <Field label="Description">{(p) => <Textarea {...p} value={v.description} onChange={(e) => setV((s) => ({ ...s, description: e.target.value }))} />}</Field>
                <FormError error={save.error} />
              </div>
            </Modal>
            <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} title="Delete document?" confirmLabel="Delete permanently" onConfirm={async () => { await api.delete(`/documents/${d.id}`); toast.success("Document deleted"); router.push("/documents"); }}>
              The file is removed from storage. The deletion is recorded in the audit log.
            </ConfirmDialog>
          </>
        );
      }}
    </AsyncContent>
  );
}
