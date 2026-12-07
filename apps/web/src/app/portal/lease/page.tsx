"use client";

import type { LeaseDto } from "@estatehub/types";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { DataTable } from "@/components/ui/table";
import { AsyncContent, EmptyState } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { formatDate, formatMoney } from "@/lib/format";

export default function PortalLeasePage() {
  const state = useApi<{ current: LeaseDto | null; history: LeaseDto[] }>("/portal/lease");
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">My lease</h1>
      <AsyncContent state={state}>
        {({ current, history }) => (
          <>
            {current ? (
              <Card>
                <CardHeader title={`${current.property.name} · Unit ${current.unit.unitNumber}`} actions={<StatusBadge status={current.status} />} />
                <CardBody className="space-y-4">
                  {current.daysUntilExpiry !== null && current.daysUntilExpiry <= 90 && (
                    <Notice tone="warning">Your lease ends in {current.daysUntilExpiry} days. Talk to your property manager about renewal.</Notice>
                  )}
                  <DescriptionList
                    columns={3}
                    items={[
                      { label: "Start date", value: formatDate(current.startDate) },
                      { label: "End date", value: formatDate(current.endDate) },
                      { label: "Monthly rent", value: formatMoney(current.monthlyRent, { cents: true }) },
                      { label: "Rent due", value: `Day ${current.rentDueDay} of each month` },
                      { label: "Security deposit", value: formatMoney(current.securityDeposit, { cents: true }) },
                      { label: "Leaseholders", value: current.tenants.map((t) => t.name).join(", ") },
                    ]}
                  />
                  <p className="text-xs text-slate-500">Signed lease documents are available under Documents.</p>
                </CardBody>
              </Card>
            ) : (
              <Card><EmptyState title="No active lease" description="Your property manager hasn't activated a lease for you yet." /></Card>
            )}
            {history.length > 0 && (
              <Card>
                <CardHeader title="Lease history" />
                <DataTable
                  rows={history}
                  rowKey={(l) => l.id}
                  columns={[
                    { key: "u", header: "Home", cell: (l) => `${l.property.name} · Unit ${l.unit.unitNumber}` },
                    { key: "t", header: "Term", cell: (l) => `${formatDate(l.startDate)} – ${formatDate(l.endDate)}` },
                    { key: "r", header: "Rent", align: "right", cell: (l) => formatMoney(l.monthlyRent) },
                    { key: "s", header: "Status", cell: (l) => <StatusBadge status={l.status} /> },
                  ]}
                />
              </Card>
            )}
          </>
        )}
      </AsyncContent>
    </div>
  );
}
