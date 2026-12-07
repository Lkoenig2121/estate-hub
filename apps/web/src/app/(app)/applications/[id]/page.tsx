"use client";

import Link from "next/link";
import { use, useState } from "react";
import { FilePlus2, Pencil, ShieldCheck } from "lucide-react";
import { APPLICATION_TRANSITIONS, SCREENING_STATUSES, type ApplicationDto, type ApplicationStatus } from "@estatehub/types";
import { ApplicationFormModal } from "@/components/applications/application-form-modal";
import { DocumentsPanel } from "@/components/documents/document-components";
import { LeaseFormModal } from "@/components/leases/lease-components";
import { useSession } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { AsyncContent } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { enumLabel, formatDate, formatDateTime, formatMoney } from "@/lib/format";

const ACTION_LABELS: Partial<Record<ApplicationStatus, { label: string; variant: "primary" | "secondary" | "danger" | "success" }>> = {
  UNDER_REVIEW: { label: "Start review", variant: "secondary" },
  ADDITIONAL_INFO_REQUIRED: { label: "Request info", variant: "secondary" },
  APPROVED: { label: "Approve", variant: "success" },
  REJECTED: { label: "Reject", variant: "danger" },
  WITHDRAWN: { label: "Mark withdrawn", variant: "secondary" },
  SUBMITTED: { label: "Mark submitted", variant: "secondary" },
};

export default function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<ApplicationDto>(`/applications/${id}`);
  const [decision, setDecision] = useState<ApplicationStatus | null>(null);
  const [notes, setNotes] = useState("");
  const [editing, setEditing] = useState(false);
  const [screening, setScreening] = useState(false);
  const [leasing, setLeasing] = useState(false);
  const decide = useAction((status: ApplicationStatus) => api.post<ApplicationDto>(`/applications/${id}/status`, { status, decisionNotes: notes }));
  const [scr, setScr] = useState({ screeningStatus: "PENDING", screeningProvider: "", screeningRef: "" });
  const saveScreening = useAction(() => api.put(`/applications/${id}/screening`, scr));

  return (
    <AsyncContent state={state}>
      {(a) => {
        const next = APPLICATION_TRANSITIONS[a.status];
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: "Applications", href: "/applications" }, { label: `${a.firstName} ${a.lastName}` }]}
              title={<span className="flex items-center gap-3">{a.firstName} {a.lastName} <StatusBadge status={a.status} /></span>}
              description={`${a.property.name}${a.unit ? ` · Unit ${a.unit.unitNumber}` : ""} · submitted ${a.submittedAt ? formatDateTime(a.submittedAt) : "— (draft)"}`}
              actions={
                can("application:review") && (
                  <>
                    {next.length > 0 && <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>}
                    {next.map((s) => {
                      const meta = ACTION_LABELS[s];
                      return meta ? <Button key={s} variant={meta.variant} onClick={() => { setNotes(a.decisionNotes ?? ""); setDecision(s); }}>{meta.label}</Button> : null;
                    })}
                    {a.status === "APPROVED" && a.tenantId && can("lease:write") && <Button icon={<FilePlus2 className="h-4 w-4" />} onClick={() => setLeasing(true)}>Create lease</Button>}
                  </>
                )
              }
            />
            {a.status === "APPROVED" && a.tenantId && (
              <div className="mb-4"><Notice tone="success" title="Approved">A tenant profile was created. <Link href={`/tenants/${a.tenantId}`} className="font-medium underline">Open tenant</Link> or create the lease to move them in.</Notice></div>
            )}
            {a.decisionNotes && <div className="mb-4"><Notice tone={a.status === "REJECTED" ? "warning" : "info"} title={`Reviewer notes${a.reviewedBy ? ` · ${a.reviewedBy}` : ""}`}>{a.decisionNotes}</Notice></div>}
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Applicant" />
                <CardBody>
                  <DescriptionList
                    columns={3}
                    items={[
                      { label: "Email", value: a.email },
                      { label: "Phone", value: a.phone ?? "—" },
                      { label: "Date of birth", value: formatDate(a.dateOfBirth) },
                      { label: "Current address", value: a.currentAddress ?? "—" },
                      { label: "Employer", value: a.employer ?? "—" },
                      { label: "Job title", value: a.jobTitle ?? "—" },
                      { label: "Monthly income", value: formatMoney(a.monthlyIncome) },
                      { label: "Income / rent", value: a.incomeToRentRatio ? `${a.incomeToRentRatio.toFixed(2)}×` : "—" },
                      { label: "Desired move-in", value: formatDate(a.desiredMoveIn) },
                      { label: "Occupants", value: a.occupants },
                      { label: "Pets", value: a.hasPets ? a.petDetails ?? "Yes" : "No" },
                      { label: "Notes", value: a.applicantNotes ?? "—" },
                    ]}
                  />
                  {a.references && a.references.length > 0 && (
                    <div className="mt-6">
                      <p className="mb-2 text-xs font-medium text-slate-500">References</p>
                      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                        {a.references.map((r, i) => (
                          <li key={i} className="flex justify-between px-3 py-2"><span>{r.name}{r.relationship ? ` · ${r.relationship}` : ""}</span><span className="text-slate-500">{r.phone ?? r.email ?? ""}</span></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Screening" description="Provider-agnostic hook for background & credit checks" actions={can("application:review") && <Button size="sm" variant="secondary" icon={<ShieldCheck className="h-3.5 w-3.5" />} onClick={() => setScreening(true)}>Update</Button>} />
                <CardBody>
                  <DescriptionList columns={1} items={[
                    { label: "Status", value: <StatusBadge status={a.screeningStatus} /> },
                    { label: "Provider", value: a.screeningProvider ?? "—" },
                    { label: "Reference", value: a.screeningRef ?? "—" },
                  ]} />
                  <p className="mt-4 text-xs text-slate-500">No screening provider is connected. Record the outcome of an authorized external screening here; an integration can update these fields automatically later.</p>
                </CardBody>
              </Card>
            </div>
            <Card className="mt-6">
              <CardHeader title="Supporting documents" />
              <DocumentsPanel links={{ applicationId: a.id, propertyId: a.property.id }} compact />
            </Card>

            <Modal
              open={Boolean(decision)}
              onClose={() => setDecision(null)}
              title={decision ? `${ACTION_LABELS[decision]?.label ?? enumLabel(decision)}` : ""}
              footer={<><Button variant="secondary" onClick={() => setDecision(null)}>Cancel</Button><Button variant={decision ? ACTION_LABELS[decision]?.variant ?? "primary" : "primary"} loading={decide.pending} onClick={async () => { if (decision && (await decide.run(decision))) { toast.success(`Application ${enumLabel(decision).toLowerCase()}`); setDecision(null); state.reload(); } }}>Confirm</Button></>}
            >
              <div className="space-y-3">
                {decision === "APPROVED" && <Notice tone="success">Approving creates (or links) a tenant profile for {a.email} so you can create the lease.</Notice>}
                <Field label={decision === "ADDITIONAL_INFO_REQUIRED" ? "What information is needed?" : "Decision notes"}>{(p) => <Textarea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />}</Field>
                <FormError error={decide.error} />
              </div>
            </Modal>
            <Modal open={screening} onClose={() => setScreening(false)} title="Record screening" footer={<><Button variant="secondary" onClick={() => setScreening(false)}>Cancel</Button><Button loading={saveScreening.pending} onClick={async () => { if (await saveScreening.run()) { toast.success("Screening updated"); setScreening(false); state.reload(); } }}>Save</Button></>}>
              <div className="space-y-4">
                <Field label="Status">{(p) => <Select {...p} value={scr.screeningStatus} onChange={(e) => setScr((s) => ({ ...s, screeningStatus: e.target.value }))} options={SCREENING_STATUSES} />}</Field>
                <Field label="Provider">{(p) => <Input {...p} value={scr.screeningProvider} onChange={(e) => setScr((s) => ({ ...s, screeningProvider: e.target.value }))} />}</Field>
                <Field label="Report reference">{(p) => <Input {...p} value={scr.screeningRef} onChange={(e) => setScr((s) => ({ ...s, screeningRef: e.target.value }))} />}</Field>
                <FormError error={saveScreening.error} />
              </div>
            </Modal>
            {editing && <ApplicationFormModal application={a} onClose={() => setEditing(false)} onSaved={state.reload} />}
            {leasing && a.tenantId && <LeaseFormModal open onClose={() => setLeasing(false)} onSaved={(l) => { window.location.href = `/leases/${l.id}`; }} defaults={{ propertyId: a.property.id, unitId: a.unit?.id, tenantIds: [a.tenantId] }} />}
          </>
        );
      }}
    </AsyncContent>
  );
}
