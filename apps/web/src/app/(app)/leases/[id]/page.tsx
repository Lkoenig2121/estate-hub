"use client";

import Link from "next/link";
import { use, useState } from "react";
import { CalendarCheck2, CircleStop, PlayCircle, RefreshCw } from "lucide-react";
import type { LeaseDto } from "@estatehub/types";
import { DocumentsPanel } from "@/components/documents/document-components";
import { InvoicesPanel, PaymentsPanel } from "@/components/finance/finance-components";
import { useSession } from "@/components/providers/session-provider";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, FormError, FormGrid, Input, Textarea, fieldErrors } from "@/components/ui/form";
import { Notice, PageHeader, StatCard, Tabs } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { AsyncContent } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatDate, formatMoney, todayIso } from "@/lib/format";

type LeaseWithSuggestion = LeaseDto & { renewalSuggestion?: { endDate: string; monthlyRent: string } };

export default function LeaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<LeaseWithSuggestion>(`/leases/${id}`);
  const [tab, setTab] = useState("invoices");
  const [renewing, setRenewing] = useState(false);
  const [terminating, setTerminating] = useState(false);
  const [activating, setActivating] = useState(false);
  const [renew, setRenew] = useState({ endDate: "", monthlyRent: "", notes: "" });
  const [term, setTerm] = useState({ terminatedAt: todayIso(), notes: "" });
  const renewAction = useAction(() => api.post<LeaseDto>(`/leases/${id}/renew`, renew));
  const terminateAction = useAction(() => api.post<LeaseDto>(`/leases/${id}/terminate`, term));
  const renewErrors = fieldErrors(renewAction.error);

  return (
    <AsyncContent state={state}>
      {(l) => {
        const editable = can("lease:write");
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: "Leases", href: "/leases" }, { label: `${l.property.name} · Unit ${l.unit.unitNumber}` }]}
              title={<span className="flex items-center gap-3">Lease · Unit {l.unit.unitNumber} <StatusBadge status={l.status} /></span>}
              description={<Link href={`/properties/${l.property.id}`} className="hover:text-brand-700">{l.property.name}</Link>}
              actions={
                editable && (
                  <>
                    {l.status === "DRAFT" && <Button icon={<PlayCircle className="h-4 w-4" />} onClick={() => setActivating(true)}>Activate</Button>}
                    {["ACTIVE", "EXPIRED"].includes(l.status) && !l.renewalId && (
                      <Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => { setRenew({ endDate: l.renewalSuggestion?.endDate ?? "", monthlyRent: l.renewalSuggestion?.monthlyRent ?? l.monthlyRent, notes: "" }); setRenewing(true); }}>Renew lease</Button>
                    )}
                    {["ACTIVE", "DRAFT"].includes(l.status) && <Button variant="secondary" icon={<CircleStop className="h-4 w-4" />} onClick={() => setTerminating(true)}>Terminate</Button>}
                  </>
                )
              }
            />
            {l.renewalId && <div className="mb-4"><Notice tone="success">This lease was renewed. <Link href={`/leases/${l.renewalId}`} className="font-medium underline">Open the renewal</Link>.</Notice></div>}
            {l.renewedFromId && <div className="mb-4"><Notice>This lease renews a <Link href={`/leases/${l.renewedFromId}`} className="font-medium underline">previous lease</Link>.</Notice></div>}
            {l.daysUntilExpiry !== null && l.daysUntilExpiry <= 90 && !l.renewalId && (
              <div className="mb-4"><Notice tone="warning" title={`Expires in ${l.daysUntilExpiry} days`}>Start the renewal conversation or plan the turnover for this unit.</Notice></div>
            )}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Monthly rent" value={formatMoney(l.monthlyRent)} tone="positive" />
              <StatCard label="Security deposit" value={formatMoney(l.securityDeposit)} />
              <StatCard label="Outstanding" value={formatMoney(l.outstandingBalance, { cents: true })} tone={Number(l.outstandingBalance) > 0 ? "negative" : "default"} />
              <StatCard label="Days to expiry" value={l.daysUntilExpiry ?? "—"} icon={<CalendarCheck2 className="h-4 w-4" />} />
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Terms" />
                <CardBody>
                  <DescriptionList
                    columns={3}
                    items={[
                      { label: "Start date", value: formatDate(l.startDate) },
                      { label: "End date", value: formatDate(l.endDate) },
                      { label: "Rent due day", value: `Day ${l.rentDueDay} of each month` },
                      { label: "Unit", value: <Link href={`/units/${l.unit.id}`} className="text-brand-700 hover:underline">Unit {l.unit.unitNumber}</Link> },
                      { label: "Terminated", value: formatDate(l.terminatedAt) },
                      { label: "Created", value: formatDate(l.createdAt) },
                      { label: "Notes", value: l.notes ?? "—" },
                    ]}
                  />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Tenants" />
                <ul className="divide-y divide-slate-100">
                  {l.tenants.map((t) => (
                    <li key={t.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <Link href={`/tenants/${t.id}`} className="text-sm font-medium text-slate-900 hover:text-brand-700">{t.name}</Link>
                        <p className="text-xs text-slate-500">{t.email}</p>
                      </div>
                      {t.isPrimary && <Badge tone="navy">Primary</Badge>}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
            <div className="mt-6">
              <Tabs active={tab} onChange={setTab} tabs={[{ id: "invoices", label: "Invoices" }, { id: "payments", label: "Payments" }, { id: "documents", label: "Lease documents" }]} />
              <Card className="mt-4">
                {tab === "invoices" && <InvoicesPanel leaseId={l.id} propertyId={l.property.id} compact />}
                {tab === "payments" && <PaymentsPanel leaseId={l.id} compact />}
                {tab === "documents" && <DocumentsPanel links={{ leaseId: l.id, propertyId: l.property.id, tenantId: l.tenants.find((t) => t.isPrimary)?.id }} compact />}
              </Card>
            </div>

            <Modal open={renewing} onClose={() => setRenewing(false)} title="Renew lease" description={`The renewal starts the day after ${formatDate(l.endDate)}.`} footer={<><Button variant="secondary" onClick={() => setRenewing(false)}>Cancel</Button><Button loading={renewAction.pending} onClick={async () => { const r = await renewAction.run(); if (r) { toast.success("Lease renewed"); window.location.href = `/leases/${r.id}`; } }}>Create renewal</Button></>}>
              <div className="space-y-4">
                <FormGrid>
                  <Field label="New end date" error={renewErrors.endDate} required>{(p) => <Input {...p} type="date" value={renew.endDate} onChange={(e) => setRenew((s) => ({ ...s, endDate: e.target.value }))} />}</Field>
                  <Field label="New monthly rent ($)" error={renewErrors.monthlyRent} required hint={`Current ${formatMoney(l.monthlyRent)}`}>{(p) => <Input {...p} inputMode="decimal" value={renew.monthlyRent} onChange={(e) => setRenew((s) => ({ ...s, monthlyRent: e.target.value }))} />}</Field>
                  <Field label="Notes" className="sm:col-span-2">{(p) => <Textarea {...p} value={renew.notes} onChange={(e) => setRenew((s) => ({ ...s, notes: e.target.value }))} rows={2} />}</Field>
                </FormGrid>
                {!Object.keys(renewErrors).length && <FormError error={renewAction.error} />}
              </div>
            </Modal>
            <Modal open={terminating} onClose={() => setTerminating(false)} title="Terminate lease" footer={<><Button variant="secondary" onClick={() => setTerminating(false)}>Cancel</Button><Button variant="danger" loading={terminateAction.pending} onClick={async () => { if (await terminateAction.run()) { toast.success("Lease terminated"); setTerminating(false); state.reload(); } }}>Terminate lease</Button></>}>
              <div className="space-y-4">
                <Notice tone="warning">The unit becomes vacant and unpaid rent invoices for periods after the termination date are voided. Paid invoices are untouched.</Notice>
                <Field label="Effective date" required>{(p) => <Input {...p} type="date" value={term.terminatedAt} onChange={(e) => setTerm((s) => ({ ...s, terminatedAt: e.target.value }))} />}</Field>
                <Field label="Reason / notes">{(p) => <Textarea {...p} value={term.notes} onChange={(e) => setTerm((s) => ({ ...s, notes: e.target.value }))} rows={2} />}</Field>
                <FormError error={terminateAction.error} />
              </div>
            </Modal>
            <ConfirmDialog open={activating} onClose={() => setActivating(false)} title="Activate lease?" tone="primary" confirmLabel="Activate" onConfirm={async () => { await api.patch(`/leases/${l.id}`, { status: "ACTIVE" }); toast.success("Lease activated"); state.reload(); }}>
              The unit will be marked occupied and the tenants become active.
            </ConfirmDialog>
          </>
        );
      }}
    </AsyncContent>
  );
}
