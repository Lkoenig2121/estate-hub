"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { MAINTENANCE_CATEGORIES, type MaintenanceDto } from "@estatehub/types";
import { FilePicker, multipart } from "@/components/maintenance/maintenance-components";
import { PhotoStrip } from "@/components/maintenance/photo-strip";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { Checkbox, Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { api } from "@/lib/api";
import { enumLabel, formatDate, formatDateTime, timeAgo } from "@/lib/format";

function NewRequestModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ title: "", description: "", category: "GENERAL", priority: "MEDIUM", permissionToEnter: false });
  const [files, setFiles] = useState<File[]>([]);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => api.upload<MaintenanceDto>("/portal/maintenance", multipart(v, files)));
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success("Request submitted. Your property manager has been notified.");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title="Request maintenance" description="For emergencies (fire, flooding, gas smell) call 911 and your property manager immediately." size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="portal-mr" loading={pending}>Submit request</Button></>}>
      <form id="portal-mr" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="What's the problem?" error={errors.title} required className="sm:col-span-2">{(p) => <Input {...p} value={v.title} onChange={set("title")} placeholder="e.g. Bathroom faucet dripping" />}</Field>
          <Field label="Details" error={errors.description} required className="sm:col-span-2" hint="Where is it, when did it start, anything you've tried?">{(p) => <Textarea {...p} value={v.description} onChange={set("description")} rows={4} />}</Field>
          <Field label="Category">{(p) => <Select {...p} value={v.category} onChange={set("category")} options={MAINTENANCE_CATEGORIES} />}</Field>
          <Field label="Urgency">{(p) => <Select {...p} value={v.priority} onChange={set("priority")} options={[{ value: "LOW", label: "Low – whenever convenient" }, { value: "MEDIUM", label: "Medium – within a few days" }, { value: "HIGH", label: "High – affects daily living" }]} />}</Field>
          <div className="sm:col-span-2"><Checkbox label="Permission to enter" description="A technician may enter if I'm not home." checked={v.permissionToEnter} onChange={(e) => setV((s) => ({ ...s, permissionToEnter: e.target.checked }))} /></div>
          <div className="sm:col-span-2"><FilePicker files={files} onChange={setFiles} /></div>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

function RequestDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: m } = useApi<MaintenanceDto>(`/portal/maintenance/${id}`);
  return (
    <Modal open onClose={onClose} title={m?.title ?? "Request"} size="lg">
      {m && (
        <div className="space-y-4">
          <div className="flex gap-2"><StatusBadge status={m.status} /><StatusBadge status={m.priority} /></div>
          <p className="whitespace-pre-line text-sm text-slate-700">{m.description}</p>
          <DescriptionList columns={3} items={[
            { label: "Category", value: enumLabel(m.category) },
            { label: "Submitted", value: formatDateTime(m.createdAt) },
            { label: "Technician", value: m.assignedVendor?.name ?? "Not yet assigned" },
            { label: "Scheduled", value: formatDate(m.scheduledFor) },
            { label: "Completed", value: formatDateTime(m.completedAt) },
            { label: "Permission to enter", value: m.permissionToEnter ? "Yes" : "No" },
          ]} />
          <PhotoStrip requestId={m.id} listPath="/portal/documents" canUpload={!["COMPLETED", "CANCELED"].includes(m.status)} uploadPath={`/portal/maintenance/${m.id}/photos`} />
        </div>
      )}
    </Modal>
  );
}

function PortalMaintenance() {
  const params = useSearchParams();
  const list = useListState({}, 15);
  const { data, meta, error, loading, reload } = useApi<MaintenanceDto[]>("/portal/maintenance", list.query);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  useEffect(() => {
    if (params.get("new") === "1") setCreating(true);
  }, [params]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Maintenance</h1>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New request</Button>
      </div>
      <Card>
        <CardHeader title="Your requests" />
        <DataTable
          rows={data}
          loading={loading}
          error={error}
          onRetry={reload}
          rowKey={(m) => m.id}
          columns={[
            { key: "t", header: "Request", cell: (m) => <button type="button" onClick={() => setViewing(m.id)} className="text-left font-medium text-slate-900 hover:text-brand-700">{m.title}</button> },
            { key: "c", header: "Category", cell: (m) => enumLabel(m.category) },
            { key: "p", header: "Urgency", cell: (m) => <StatusBadge status={m.priority} /> },
            { key: "d", header: "Submitted", cell: (m) => timeAgo(m.createdAt) },
            { key: "s", header: "Status", cell: (m) => <StatusBadge status={m.status} /> },
          ]}
        />
        <Pagination meta={meta} onPage={list.setPage} />
      </Card>
      <Card><CardBody className="text-sm text-slate-500">Status updates appear in your notifications. Requests move through Open → In progress / Scheduled → Completed.</CardBody></Card>
      {creating && <NewRequestModal onClose={() => setCreating(false)} onSaved={reload} />}
      {viewing && <RequestDetail id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

export default function PortalMaintenancePage() {
  return (
    <Suspense>
      <PortalMaintenance />
    </Suspense>
  );
}
