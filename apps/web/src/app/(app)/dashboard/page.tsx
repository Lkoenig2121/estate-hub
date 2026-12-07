"use client";

import Link from "next/link";
import { AlertTriangle, Building2, CalendarClock, DoorOpen, Percent, Plus, Wallet, Wrench } from "lucide-react";
import type { DashboardOverview } from "@estatehub/types";
import { GroupedBarChart, TrendAreaChart, TrendLineChart, CHART_COLORS } from "@/components/charts/charts";
import { useSession } from "@/components/providers/session-provider";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader, StatCard } from "@/components/ui/misc";
import { AsyncContent, EmptyState, Skeleton } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { formatDate, formatMoney, formatPercent, timeAgo } from "@/lib/format";

const ENTITY_LINKS: Record<string, string> = {
  Property: "/properties/",
  Lease: "/leases/",
  Tenant: "/tenants/",
  TenantApplication: "/applications/",
  MaintenanceRequest: "/maintenance/",
  Document: "/documents/",
  Unit: "/units/",
};

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[104px] rounded-xl" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { session, can } = useSession();
  const overview = useApi<DashboardOverview>("/analytics/overview");

  return (
    <>
      <PageHeader
        title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${session.user.firstName}`}
        description={`Here's what's happening across ${session.organization?.name ?? "your portfolio"} today.`}
        actions={
          can("property:write") && (
            <>
              <ButtonLink href="/properties/map" variant="secondary">Map explorer</ButtonLink>
              <ButtonLink href="/properties/new" icon={<Plus className="h-4 w-4" />}>Add property</ButtonLink>
            </>
          )
        }
      />
      <AsyncContent state={overview} loading={<DashboardSkeleton />}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Total properties" value={d.kpis.totalProperties} icon={<Building2 className="h-4 w-4" />} href="/properties" />
              <StatCard label="Rental units" value={d.kpis.totalUnits} icon={<DoorOpen className="h-4 w-4" />} hint={`${d.kpis.occupiedUnits} occupied`} href="/units" />
              <StatCard label="Occupancy rate" value={formatPercent(d.kpis.occupancyRate)} tone={d.kpis.occupancyRate >= 90 ? "positive" : "warning"} icon={<Percent className="h-4 w-4" />} hint={`${d.kpis.vacantUnits} vacant`} />
              <StatCard label="Vacant units" value={d.kpis.vacantUnits} tone={d.kpis.vacantUnits ? "warning" : "default"} icon={<DoorOpen className="h-4 w-4" />} href="/units?status=VACANT" />
              <StatCard label="Monthly rental revenue" value={formatMoney(d.kpis.monthlyRevenue)} tone="positive" icon={<Wallet className="h-4 w-4" />} hint="Scheduled rent, active leases" href="/financials" />
              <StatCard label="Outstanding rent" value={formatMoney(d.kpis.outstandingRent)} tone={Number(d.kpis.outstandingRent) > 0 ? "negative" : "default"} icon={<AlertTriangle className="h-4 w-4" />} hint={`${formatMoney(d.kpis.collectedThisMonth)} collected this month`} href="/financials/payments" />
              <StatCard label="Open maintenance" value={d.kpis.openMaintenance} icon={<Wrench className="h-4 w-4" />} hint={d.kpis.urgentMaintenance ? <span className="text-amber-700">{d.kpis.urgentMaintenance} high priority</span> : "No urgent requests"} href="/maintenance" />
              <StatCard label="Leases expiring (90 days)" value={d.kpis.expiringLeases} tone={d.kpis.expiringLeases ? "warning" : "default"} icon={<CalendarClock className="h-4 w-4" />} href="/leases?expiring=90" />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Monthly revenue" description="Rent billed vs. collected, last 12 months" />
                <CardBody>
                  <TrendAreaChart data={d.revenue} series={[{ key: "billed", label: "Billed", color: CHART_COLORS.navy }, { key: "collected", label: "Collected", color: CHART_COLORS.green }]} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Occupancy trend" description="Units under lease at month end" />
                <CardBody>
                  <TrendLineChart data={d.occupancy} series={[{ key: "occupancyRate", label: "Occupancy", color: CHART_COLORS.green }]} domain={[0, 100]} />
                </CardBody>
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="Property performance" description="Collected revenue vs. operating expenses, trailing 12 months" />
                <CardBody>
                  {d.propertyPerformance.length ? (
                    <GroupedBarChart
                      layout="vertical"
                      xKey="name"
                      height={Math.max(220, d.propertyPerformance.length * 44)}
                      data={d.propertyPerformance}
                      series={[{ key: "revenue", label: "Revenue", color: CHART_COLORS.green }, { key: "expenses", label: "Expenses", color: CHART_COLORS.slate }]}
                    />
                  ) : (
                    <EmptyState title="No properties yet" />
                  )}
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Maintenance activity" description="Requests opened vs. completed" />
                <CardBody>
                  <GroupedBarChart format="number" data={d.maintenanceActivity} series={[{ key: "opened", label: "Opened", color: CHART_COLORS.amber }, { key: "completed", label: "Completed", color: CHART_COLORS.navy }]} />
                </CardBody>
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="Upcoming lease expirations" description="Active leases ending within 90 days" actions={<Link href="/leases?expiring=90" className="text-xs font-medium text-brand-600 hover:text-brand-700">View all</Link>} />
                {d.upcomingExpirations.length ? (
                  <ul className="divide-y divide-slate-100">
                    {d.upcomingExpirations.map((l) => (
                      <li key={l.leaseId}>
                        <Link href={`/leases/${l.leaseId}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">{l.tenant}</p>
                            <p className="truncate text-xs text-slate-500">{l.property} · Unit {l.unit} · {formatMoney(l.monthlyRent)}/mo</p>
                          </div>
                          <div className="text-right">
                            <Badge tone={l.daysLeft <= 30 ? "red" : l.daysLeft <= 60 ? "amber" : "gray"}>{l.daysLeft} days</Badge>
                            <p className="mt-1 text-2xs text-slate-400">{formatDate(l.endDate)}</p>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No leases expiring soon" />
                )}
              </Card>
              <Card>
                <CardHeader title="Recent activity" description="Latest changes across your organization" actions={can("audit:read") && <Link href="/settings/audit-logs" className="text-xs font-medium text-brand-600 hover:text-brand-700">Audit log</Link>} />
                <ul className="divide-y divide-slate-100">
                  {d.recentActivity.map((a) => {
                    const base = ENTITY_LINKS[a.entityType];
                    const href = base && a.entityId ? `${base}${a.entityId}` : null;
                    const inner = (
                      <div className="flex items-start gap-3 px-5 py-3">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-slate-700">{a.summary}</p>
                          <p className="mt-0.5 text-2xs text-slate-400">{a.actor ?? "System"} · {timeAgo(a.createdAt)}</p>
                        </div>
                      </div>
                    );
                    return <li key={a.id}>{href ? <Link href={href} className="block hover:bg-slate-50">{inner}</Link> : inner}</li>;
                  })}
                  {!d.recentActivity.length && <EmptyState title="No activity yet" />}
                </ul>
              </Card>
            </div>
          </div>
        )}
      </AsyncContent>
    </>
  );
}
