"use client";

import Link from "next/link";
import { use, useState } from "react";
import { Archive, ArchiveRestore, FilePlus2, Pencil } from "lucide-react";
import type { UnitDto } from "@estatehub/types";
import { DocumentsPanel } from "@/components/documents/document-components";
import { LeaseFormModal } from "@/components/leases/lease-components";
import { MaintenanceTable } from "@/components/maintenance/maintenance-components";
import { useSession } from "@/components/providers/session-provider";
import { UnitFormModal } from "@/components/units/unit-form-modal";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { PageHeader } from "@/components/ui/misc";
import { AsyncContent, EmptyState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";

export default function UnitDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<UnitDto>(`/units/${id}`);
  const [editing, setEditing] = useState(false);
  const [leasing, setLeasing] = useState(false);
  const [archiving, setArchiving] = useState(false);

  return (
    <AsyncContent state={state}>
      {(u) => (
        <>
          <PageHeader
            breadcrumbs={[{ label: "Units", href: "/units" }, { label: u.property.name, href: `/properties/${u.property.id}?tab=units` }, { label: `Unit ${u.unitNumber}` }]}
            title={<span className="flex items-center gap-3">Unit {u.unitNumber} <StatusBadge status={u.archivedAt ? "ARCHIVED" : u.status} /></span>}
            description={<Link href={`/properties/${u.property.id}`} className="hover:text-brand-700">{u.property.name}</Link>}
            actions={
              can("unit:write") &&
              (u.archivedAt ? (
                <Button variant="secondary" icon={<ArchiveRestore className="h-4 w-4" />} onClick={async () => { try { await api.post(`/units/${u.id}/restore`); toast.success("Unit restored"); state.reload(); } catch (e) { toast.error(errorMessage(e)); } }}>Restore</Button>
              ) : (
                <>
                  {!u.currentLease && can("lease:write") && <Button icon={<FilePlus2 className="h-4 w-4" />} onClick={() => setLeasing(true)}>Create lease</Button>}
                  <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>
                  {!u.currentLease && <Button variant="secondary" icon={<Archive className="h-4 w-4" />} onClick={() => setArchiving(true)}>Archive</Button>}
                </>
              ))
            }
          />
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Unit information" />
              <CardBody>
                <DescriptionList
                  columns={3}
                  items={[
                    { label: "Bedrooms", value: u.bedrooms },
                    { label: "Bathrooms", value: u.bathrooms },
                    { label: "Square feet", value: u.squareFeet ? formatNumber(u.squareFeet) : "—" },
                    { label: "Market rent", value: formatMoney(u.marketRent) },
                    { label: "Security deposit", value: formatMoney(u.securityDeposit) },
                    { label: "Available from", value: formatDate(u.availableFrom) },
                    { label: "Notes", value: u.notes ?? "—" },
                  ]}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Current lease" />
              {u.currentLease ? (
                <CardBody>
                  <DescriptionList
                    columns={1}
                    items={[
                      { label: "Tenants", value: u.currentLease.tenants.map((t) => <Link key={t.id} href={`/tenants/${t.id}`} className="mr-2 text-brand-700 hover:underline">{t.name}</Link>) },
                      { label: "Term", value: `${formatDate(u.currentLease.startDate)} – ${formatDate(u.currentLease.endDate)}` },
                      { label: "Rent", value: <span className="text-emerald-700">{formatMoney(u.currentLease.monthlyRent)}/month</span> },
                    ]}
                  />
                  <Link href={`/leases/${u.currentLease.id}`} className="mt-4 inline-block text-sm font-medium text-brand-600 hover:text-brand-700">Open lease →</Link>
                </CardBody>
              ) : (
                <EmptyState title="Vacant" description="No active lease on this unit." />
              )}
            </Card>
          </div>
          <Card className="mt-6">
            <CardHeader title="Maintenance" />
            <MaintenanceTable propertyId={u.propertyId} unitId={u.id} />
          </Card>
          <Card className="mt-6">
            <CardHeader title="Documents" />
            <DocumentsPanel links={{ propertyId: u.propertyId, unitId: u.id }} compact />
          </Card>
          {editing && <UnitFormModal open unit={u} onClose={() => setEditing(false)} onSaved={state.reload} />}
          {leasing && <LeaseFormModal open onClose={() => setLeasing(false)} onSaved={state.reload} defaults={{ propertyId: u.propertyId, unitId: u.id, monthlyRent: u.marketRent }} />}
          <ConfirmDialog open={archiving} onClose={() => setArchiving(false)} title={`Archive unit ${u.unitNumber}?`} confirmLabel="Archive" onConfirm={async () => { await api.post(`/units/${u.id}/archive`); toast.success("Unit archived"); state.reload(); }}>
            The unit will be taken off the market and hidden from lists. Lease and payment history is kept.
          </ConfirmDialog>
        </>
      )}
    </AsyncContent>
  );
}
