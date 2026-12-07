"use client";

import Link from "next/link";
import { use, useState } from "react";
import { Pencil } from "lucide-react";
import { MAINTENANCE_CATEGORIES, MAINTENANCE_PRIORITIES, MAINTENANCE_TRANSITIONS, type MaintenanceDto } from "@estatehub/types";
import { DocumentsPanel } from "@/components/documents/document-components";
import { PhotoStrip } from "@/components/maintenance/photo-strip";
import { WorkOrdersTable } from "@/components/maintenance/work-order-components";
import { useSession } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { Checkbox, Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { AsyncContent } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useVendorOptions } from "@/hooks/use-options";
import { api, errorMessage } from "@/lib/api";
import { enumLabel, formatDate, formatDateTime, formatMoney } from "@/lib/format";

function EditModal({ m, onClose, onSaved }: { m: MaintenanceDto; onClose: () => void; onSaved: () => void }) {
  const vendors = useVendorOptions();
  const [v, setV] = useState({
    title: m.title,
    description: m.description,
    category: m.category,
    priority: m.priority,
    assignedVendorId: m.assignedVendor?.id ?? "",
    scheduledFor: m.scheduledFor?.slice(0, 10) ?? "",
    estimatedCost: m.estimatedCost ?? "",
    actualCost: m.actualCost ?? "",
    permissionToEnter: m.permissionToEnter,
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => api.patch(`/maintenance/${m.id}`, v));
  const errors = fieldErrors(error);
  return (
    <Modal open onClose={onClose} title="Edit request" size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={pending} onClick={async () => { if (await run()) { onSaved(); onClose(); } }}>Save</Button></>}>
      <div className="space-y-4">
        <FormGrid>
          <Field label="Title" error={errors.title} required className="sm:col-span-2">{(p) => <Input {...p} value={v.title} onChange={set("title")} />}</Field>
          <Field label="Description" error={errors.description} required className="sm:col-span-2">{(p) => <Textarea {...p} value={v.description} onChange={set("description")} rows={3} />}</Field>
          <Field label="Category">{(p) => <Select {...p} value={v.category} onChange={set("category")} options={MAINTENANCE_CATEGORIES} />}</Field>
          <Field label="Priority">{(p) => <Select {...p} value={v.priority} onChange={set("priority")} options={MAINTENANCE_PRIORITIES} />}</Field>
          <Field label="Technician / vendor">{(p) => <Select {...p} value={v.assignedVendorId} onChange={set("assignedVendorId")} options={vendors} placeholder="Unassigned" />}</Field>
          <Field label="Scheduled for" error={errors.scheduledFor}>{(p) => <Input {...p} type="date" value={v.scheduledFor} onChange={set("scheduledFor")} />}</Field>
          <Field label="Estimated cost ($)" error={errors.estimatedCost}>{(p) => <Input {...p} inputMode="decimal" value={v.estimatedCost} onChange={set("estimatedCost")} />}</Field>
          <Field label="Actual cost ($)" error={errors.actualCost}>{(p) => <Input {...p} inputMode="decimal" value={v.actualCost} onChange={set("actualCost")} />}</Field>
          <div className="sm:col-span-2"><Checkbox label="Permission to enter" checked={v.permissionToEnter} onChange={(e) => setV((s) => ({ ...s, permissionToEnter: e.target.checked }))} /></div>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </div>
    </Modal>
  );
}

export default function MaintenanceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<MaintenanceDto>(`/maintenance/${id}`);
  const [editing, setEditing] = useState(false);
  const setStatus = async (status: string) => {
    try {
      await api.patch(`/maintenance/${id}`, { status });
      toast.success(`Marked ${enumLabel(status).toLowerCase()}`);
      state.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <AsyncContent state={state}>
      {(m) => (
        <>
          <PageHeader
            breadcrumbs={[{ label: "Maintenance", href: "/maintenance" }, { label: m.title }]}
            title={<span className="flex flex-wrap items-center gap-3">{m.title} <StatusBadge status={m.status} /> <StatusBadge status={m.priority} /></span>}
            description={<><Link href={`/properties/${m.property.id}`} className="hover:text-brand-700">{m.property.name}</Link>{m.unit && <> · <Link href={`/units/${m.unit.id}`} className="hover:text-brand-700">Unit {m.unit.unitNumber}</Link></>} · opened {formatDateTime(m.createdAt)}</>}
            actions={
              can("maintenance:write") && (
                <>
                  {MAINTENANCE_TRANSITIONS[m.status].map((s) => (
                    <Button key={s} size="sm" variant={s === "COMPLETED" ? "success" : s === "CANCELED" ? "ghost" : "secondary"} onClick={() => setStatus(s)}>
                      {s === "OPEN" ? "Reopen" : `Mark ${enumLabel(s).toLowerCase()}`}
                    </Button>
                  ))}
                  <Button size="sm" variant="secondary" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>Edit</Button>
                </>
              )
            }
          />
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Request details" />
              <CardBody className="space-y-5">
                <p className="whitespace-pre-line text-sm text-slate-700">{m.description}</p>
                <DescriptionList
                  columns={3}
                  items={[
                    { label: "Category", value: enumLabel(m.category) },
                    { label: "Reported by", value: m.tenant ? <Link href={`/tenants/${m.tenant.id}`} className="text-brand-700 hover:underline">{m.tenant.name}</Link> : m.submittedBy ?? "Staff" },
                    { label: "Permission to enter", value: m.permissionToEnter ? "Yes" : "No" },
                    { label: "Technician", value: m.assignedVendor?.name ?? "Unassigned" },
                    { label: "Scheduled", value: formatDate(m.scheduledFor) },
                    { label: "Completed", value: formatDateTime(m.completedAt) },
                    { label: "Estimated cost", value: formatMoney(m.estimatedCost, { cents: true }) },
                    { label: "Actual cost", value: formatMoney(m.actualCost, { cents: true }) },
                    { label: "Last updated", value: formatDateTime(m.updatedAt) },
                  ]}
                />
              </CardBody>
            </Card>
            <PhotoStrip requestId={m.id} listPath="/documents" canUpload={can("maintenance:write")} uploadPath={`/maintenance/${m.id}/photos`} onUploaded={state.reload} />
          </div>
          <Card className="mt-6">
            <CardHeader title="Work orders" />
            <WorkOrdersTable maintenanceRequestId={m.id} onChanged={state.reload} />
          </Card>
          <Card className="mt-6">
            <CardHeader title="Invoices & documents" />
            <DocumentsPanel links={{ maintenanceRequestId: m.id, propertyId: m.property.id }} compact />
          </Card>
          {editing && <EditModal m={m} onClose={() => setEditing(false)} onSaved={() => { toast.success("Request updated"); state.reload(); }} />}
        </>
      )}
    </AsyncContent>
  );
}
