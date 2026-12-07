"use client";

import Link from "next/link";
import { use, useState } from "react";
import { Archive, Copy, Mail, Pencil, Phone, Send } from "lucide-react";
import type { InvitationCreated, TenantDto } from "@estatehub/types";
import { DocumentsPanel } from "@/components/documents/document-components";
import { InvoicesPanel, PaymentsPanel } from "@/components/finance/finance-components";
import { LeasesPanel } from "@/components/leases/lease-components";
import { MaintenanceTable } from "@/components/maintenance/maintenance-components";
import { useSession } from "@/components/providers/session-provider";
import { TenantFormModal } from "@/components/tenants/tenant-components";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Avatar, Notice, PageHeader, StatCard, Tabs } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { AsyncContent } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";

export default function TenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<TenantDto>(`/tenants/${id}`);
  const [tab, setTab] = useState("leases");
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [invite, setInvite] = useState<InvitationCreated | null>(null);

  const sendInvite = async () => {
    try {
      setInvite(await api.post<InvitationCreated>(`/tenants/${id}/invite`));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <AsyncContent state={state}>
      {(t) => (
        <>
          <PageHeader
            breadcrumbs={[{ label: "Tenants", href: "/tenants" }, { label: t.fullName }]}
            title={<span className="flex items-center gap-3"><Avatar name={t.fullName} className="h-10 w-10 text-sm" />{t.fullName} <StatusBadge status={t.status} /></span>}
            actions={
              <>
                {can("tenant:invite") && !t.hasPortalAccount && !t.archivedAt && <Button variant="secondary" icon={<Send className="h-4 w-4" />} onClick={sendInvite}>Invite to portal</Button>}
                {can("tenant:write") && <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>}
                {can("tenant:write") && !t.archivedAt && <Button variant="secondary" icon={<Archive className="h-4 w-4" />} onClick={() => setArchiving(true)}>Archive</Button>}
              </>
            }
          />
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader title="Contact" />
              <CardBody className="space-y-4">
                <div className="space-y-2 text-sm">
                  <a href={`mailto:${t.email}`} className="flex items-center gap-2 text-slate-700 hover:text-brand-700"><Mail className="h-4 w-4 text-slate-400" />{t.email}</a>
                  {t.phone && <a href={`tel:${t.phone}`} className="flex items-center gap-2 text-slate-700 hover:text-brand-700"><Phone className="h-4 w-4 text-slate-400" />{t.phone}</a>}
                </div>
                <DescriptionList
                  columns={1}
                  items={[
                    { label: "Date of birth", value: formatDate(t.dateOfBirth) },
                    { label: "Emergency contact", value: t.emergencyContactName ? `${t.emergencyContactName}${t.emergencyContactPhone ? ` · ${t.emergencyContactPhone}` : ""}` : "—" },
                    { label: "Portal account", value: t.hasPortalAccount ? "Active" : "Not invited" },
                    { label: "Tenant since", value: formatDate(t.createdAt) },
                    { label: "Notes", value: t.notes ?? "—" },
                  ]}
                />
              </CardBody>
            </Card>
            <div className="space-y-6 lg:col-span-2">
              <div className="grid gap-4 sm:grid-cols-3">
                <StatCard label="Outstanding balance" value={formatMoney(t.outstandingBalance, { cents: true })} tone={Number(t.outstandingBalance) > 0 ? "negative" : "positive"} />
                <StatCard label="Monthly rent" value={formatMoney(t.currentLease?.monthlyRent)} />
                <StatCard label="Lease ends" value={<span className="text-lg">{formatDate(t.currentLease?.endDate)}</span>} />
              </div>
              <Card>
                <CardHeader title="Assigned property & unit" />
                <CardBody>
                  {t.currentLease ? (
                    <DescriptionList
                      items={[
                        { label: "Property", value: <Link href={`/properties/${t.currentLease.property.id}`} className="text-brand-700 hover:underline">{t.currentLease.property.name}</Link> },
                        { label: "Unit", value: <Link href={`/units/${t.currentLease.unit.id}`} className="text-brand-700 hover:underline">Unit {t.currentLease.unit.unitNumber}</Link> },
                        { label: "Lease", value: <Link href={`/leases/${t.currentLease.id}`} className="text-brand-700 hover:underline">{formatDate(t.currentLease.startDate)} – {formatDate(t.currentLease.endDate)}</Link> },
                        { label: "Lease status", value: <StatusBadge status={t.currentLease.status} /> },
                      ]}
                    />
                  ) : (
                    <p className="text-sm text-slate-500">No active lease.</p>
                  )}
                </CardBody>
              </Card>
            </div>
          </div>

          <div className="mt-6">
            <Tabs active={tab} onChange={setTab} tabs={[{ id: "leases", label: "Leases" }, { id: "invoices", label: "Invoices" }, { id: "payments", label: "Payment history" }, { id: "maintenance", label: "Maintenance" }, { id: "documents", label: "Documents" }]} />
            <Card className="mt-4">
              {tab === "leases" && <LeasesPanel tenantId={t.id} />}
              {tab === "invoices" && <InvoicesPanel tenantId={t.id} compact />}
              {tab === "payments" && <PaymentsPanel tenantId={t.id} compact />}
              {tab === "maintenance" && <MaintenanceTable tenantId={t.id} />}
              {tab === "documents" && <DocumentsPanel links={{ tenantId: t.id }} compact />}
            </Card>
          </div>

          {editing && <TenantFormModal open tenant={t} onClose={() => setEditing(false)} onSaved={state.reload} />}
          <ConfirmDialog open={archiving} onClose={() => setArchiving(false)} title={`Archive ${t.fullName}?`} confirmLabel="Archive" onConfirm={async () => { await api.delete(`/tenants/${t.id}`); toast.success("Tenant archived"); state.reload(); }}>
            Archived tenants are marked as past tenants. Tenants with an active lease cannot be archived.
          </ConfirmDialog>
          <Modal open={Boolean(invite)} onClose={() => setInvite(null)} title="Portal invitation created" footer={<Button onClick={() => setInvite(null)}>Done</Button>}>
            <div className="space-y-3 text-sm">
              <p>Share this link with {t.firstName}. It lets them create a portal account linked to their tenant profile and expires on {formatDate(invite?.invitation.expiresAt)}.</p>
              <div className="flex gap-2">
                <input readOnly value={invite?.acceptUrl ?? ""} className="h-9 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs" aria-label="Invitation link" onFocus={(e) => e.target.select()} />
                <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => { void navigator.clipboard.writeText(invite?.acceptUrl ?? ""); toast.success("Link copied"); }}>Copy</Button>
              </div>
              <Notice tone="warning">Outbound email is not configured in this environment, so EstateHub does not send the invitation for you.</Notice>
            </div>
          </Modal>
        </>
      )}
    </AsyncContent>
  );
}
