"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import type { AnalyticsReport } from "@estatehub/types";
import { DonutChart, GroupedBarChart, TrendAreaChart, TrendLineChart, CHART_COLORS } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FilterSelect, StatCard } from "@/components/ui/misc";
import { DataTable } from "@/components/ui/table";
import { AsyncContent, EmptyState } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { usePropertyOptions } from "@/hooks/use-options";
import { cn } from "@/lib/cn";
import { enumLabel, formatMoney, formatPercent, monthLabel } from "@/lib/format";

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Portfolio reporting used by /analytics and /financials/reports. */
export function ReportView({ focus }: { focus: "portfolio" | "financial" }) {
  const [months, setMonths] = useState("12");
  const [propertyId, setPropertyId] = useState("");
  const properties = usePropertyOptions();
  const state = useApi<AnalyticsReport>("/analytics/report", { months, propertyId });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterSelect label="Range" value={months} onChange={(v) => setMonths(v || "12")} options={[{ value: "6", label: "Last 6 months" }, { value: "12", label: "Last 12 months" }, { value: "24", label: "Last 24 months" }, { value: "36", label: "Last 36 months" }]} placeholder="Last 12 months" />
        <FilterSelect label="Property" value={propertyId} onChange={setPropertyId} options={properties} placeholder="All properties" />
        {state.data && (
          <Button variant="secondary" size="sm" className="ml-auto" icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCsv(`estatehub-${focus}-report.csv`, state.data!.monthly)}>
            Export CSV
          </Button>
        )}
      </div>
      <AsyncContent state={state}>
        {(r) => (
          <div className={cn("space-y-6", state.loading && "opacity-60")}>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Portfolio value" value={formatMoney(r.portfolioValue)} hint={`Cost basis ${formatMoney(r.purchaseCost)}`} />
              <StatCard label="Annual revenue (TTM)" value={formatMoney(r.annualRevenue)} tone="positive" />
              <StatCard label="Annual NOI (TTM)" value={formatMoney(r.annualNoi)} tone={Number(r.annualNoi) >= 0 ? "positive" : "negative"} hint={`Expenses ${formatMoney(r.annualExpenses)}`} />
              <StatCard label="Cap rate" value={r.capRate === null ? "—" : formatPercent(r.capRate, 2)} hint="NOI ÷ current value" />
              <StatCard label="Vacancy rate" value={formatPercent(r.vacancyRate)} tone={r.vacancyRate > 10 ? "warning" : "positive"} />
              <StatCard label="Rent collection (TTM)" value={formatPercent(r.collectionRate)} tone={r.collectionRate >= 95 ? "positive" : "warning"} />
              <StatCard label="Average rent / unit" value={formatMoney(r.averageRentPerUnit)} />
              <StatCard label="Maintenance cost (range)" value={formatMoney(r.maintenanceCosts.reduce((n, m) => n + m.cost, 0))} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="Monthly revenue & NOI" />
                <CardBody><TrendAreaChart data={r.monthly} series={[{ key: "revenue", label: "Revenue", color: CHART_COLORS.green }, { key: "expenses", label: "Expenses", color: CHART_COLORS.amber }, { key: "noi", label: "NOI", color: CHART_COLORS.navy }]} /></CardBody>
              </Card>
              <Card>
                <CardHeader title="Annual revenue" description="Calendar years" />
                <CardBody><GroupedBarChart xKey="year" data={r.annual} series={[{ key: "revenue", label: "Revenue", color: CHART_COLORS.green }, { key: "expenses", label: "Expenses", color: CHART_COLORS.slate }, { key: "noi", label: "NOI", color: CHART_COLORS.navy }]} /></CardBody>
              </Card>
              <Card>
                <CardHeader title="Occupancy & vacancy trends" />
                <CardBody><TrendLineChart data={r.monthly} domain={[0, 100]} series={[{ key: "occupancyRate", label: "Occupancy", color: CHART_COLORS.green }, { key: "vacancyRate", label: "Vacancy", color: CHART_COLORS.red }]} /></CardBody>
              </Card>
              <Card>
                <CardHeader title="Rent collection rate" description="Collected ÷ billed, by month" />
                <CardBody><TrendLineChart data={r.monthly} series={[{ key: "collectionRate", label: "Collection rate", color: CHART_COLORS.blue }]} /></CardBody>
              </Card>
              <Card>
                <CardHeader title="Maintenance costs" description="Repairs & maintenance expenses by month" />
                <CardBody><GroupedBarChart data={r.maintenanceCosts} series={[{ key: "cost", label: "Cost", color: CHART_COLORS.amber }]} /></CardBody>
              </Card>
              <Card>
                <CardHeader title="Maintenance by category" description="Requests opened in range" />
                <CardBody>
                  {r.maintenanceByCategory.length ? <DonutChart format="number" data={r.maintenanceByCategory.map((c) => ({ name: enumLabel(c.category), value: c.count }))} /> : <EmptyState title="No requests in range" />}
                </CardBody>
              </Card>
            </div>

            <Card>
              <CardHeader title="Individual property performance" description="Trailing 12 months" actions={<Button variant="ghost" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCsv("property-performance.csv", r.propertyPerformance)}>CSV</Button>} />
              <DataTable
                rows={r.propertyPerformance}
                rowKey={(p) => p.id}
                rowHref={(p) => `/properties/${p.id}`}
                columns={[
                  { key: "n", header: "Property", cell: (p) => <div><Link href={`/properties/${p.id}`} className="font-medium text-slate-900 hover:text-brand-700">{p.name}</Link><p className="text-xs text-slate-500">{enumLabel(p.type)} · {p.units} units</p></div> },
                  { key: "v", header: "Value", align: "right", cell: (p) => <span className="tabular-nums">{formatMoney(p.value)}</span> },
                  { key: "r", header: "Revenue", align: "right", cell: (p) => <span className="tabular-nums text-emerald-700">{formatMoney(p.revenue)}</span> },
                  { key: "e", header: "Expenses", align: "right", cell: (p) => <span className="tabular-nums">{formatMoney(p.expenses)}</span> },
                  { key: "noi", header: "NOI", align: "right", cell: (p) => <span className={cn("tabular-nums font-medium", p.noi >= 0 ? "text-emerald-700" : "text-red-600")}>{formatMoney(p.noi)}</span> },
                  { key: "cap", header: "Cap rate", align: "right", cell: (p) => (p.value ? formatPercent((p.noi / p.value) * 100, 2) : "—") },
                  { key: "o", header: "Occupancy", align: "right", cell: (p) => formatPercent(p.occupancyRate, 0) },
                ]}
              />
            </Card>
            <p className="text-xs text-slate-500">
              Revenue is cash collected; NOI excludes capital improvements and debt service. Occupancy is reconstructed from lease history at each month end
              {r.monthly.length ? ` (${monthLabel(r.monthly[0].month, true)} – ${monthLabel(r.monthly[r.monthly.length - 1].month, true)})` : ""}.
            </p>
          </div>
        )}
      </AsyncContent>
    </>
  );
}
