"use client";

import Link from "next/link";
import type { FinancialSummary } from "@estatehub/types";
import { DonutChart, GroupedBarChart, TrendAreaChart, CHART_COLORS } from "@/components/charts/charts";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, StatCard } from "@/components/ui/misc";
import { DataTable } from "@/components/ui/table";
import { AsyncContent, EmptyState } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { cn } from "@/lib/cn";
import { enumLabel, formatMoney, formatPercent } from "@/lib/format";

export default function FinancialsPage() {
  const state = useApi<FinancialSummary>("/financials/summary", { months: 12 });
  return (
    <>
      <PageHeader
        title="Financials"
        description="Rent roll, collections, expenses and net operating income (cash basis)."
        actions={
          <>
            <ButtonLink href="/financials/payments" variant="secondary">Rent & payments</ButtonLink>
            <ButtonLink href="/financials/reports">Reports</ButtonLink>
          </>
        }
      />
      <AsyncContent state={state}>
        {(s) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard label="Total monthly rent" value={formatMoney(s.scheduledRent)} tone="positive" hint="Active leases" />
              <StatCard label={`Collected · ${s.periodLabel}`} value={formatMoney(s.collected)} tone="positive" hint={`${formatPercent(s.collectionRate, 0)} of billed`} />
              <StatCard label="Outstanding rent" value={formatMoney(s.outstanding)} tone={Number(s.outstanding) > 0 ? "negative" : "default"} hint={`${formatMoney(s.overdue)} overdue`} href="/financials/payments" />
              <StatCard label="Billed this month" value={formatMoney(s.billed)} />
              <StatCard label="Operating expenses" value={formatMoney(s.operatingExpenses)} href="/financials/expenses" />
              <StatCard label="Net operating income" value={formatMoney(s.netOperatingIncome)} tone={Number(s.netOperatingIncome) >= 0 ? "positive" : "negative"} hint="Collected − opex" />
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Cash flow" description="Collected rent, operating expenses and NOI · last 12 months" />
                <CardBody>
                  <TrendAreaChart data={s.monthly} series={[{ key: "collected", label: "Collected", color: CHART_COLORS.green }, { key: "expenses", label: "Expenses", color: CHART_COLORS.amber }, { key: "noi", label: "NOI", color: CHART_COLORS.navy }]} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Expenses by category" description="Last 12 months" />
                <CardBody>
                  {s.expensesByCategory.length ? <DonutChart data={s.expensesByCategory.map((e) => ({ name: enumLabel(e.category), value: e.amount }))} /> : <EmptyState title="No expenses recorded" />}
                </CardBody>
              </Card>
            </div>
            <Card>
              <CardHeader title="Billed vs. collected" description="Monthly rent and charges" />
              <CardBody>
                <GroupedBarChart data={s.monthly} series={[{ key: "billed", label: "Billed", color: CHART_COLORS.navy }, { key: "collected", label: "Collected", color: CHART_COLORS.green }]} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Property-level revenue" description="Trailing 12 months" />
              <DataTable
                rows={s.byProperty}
                rowKey={(r) => r.property.id}
                rowHref={(r) => `/properties/${r.property.id}?tab=financials`}
                columns={[
                  { key: "p", header: "Property", cell: (r) => <Link href={`/properties/${r.property.id}?tab=financials`} className="font-medium text-slate-900 hover:text-brand-700">{r.property.name}</Link> },
                  { key: "b", header: "Billed", align: "right", cell: (r) => <span className="tabular-nums">{formatMoney(r.billed)}</span> },
                  { key: "c", header: "Collected", align: "right", cell: (r) => <span className="tabular-nums text-emerald-700">{formatMoney(r.collected)}</span> },
                  { key: "e", header: "Expenses", align: "right", cell: (r) => <span className="tabular-nums">{formatMoney(r.expenses)}</span> },
                  { key: "n", header: "NOI", align: "right", cell: (r) => <span className={cn("tabular-nums font-medium", Number(r.noi) >= 0 ? "text-emerald-700" : "text-red-600")}>{formatMoney(r.noi)}</span> },
                ]}
              />
            </Card>
          </div>
        )}
      </AsyncContent>
    </>
  );
}
