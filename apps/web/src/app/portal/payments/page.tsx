"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { InvoiceDto, PaymentDto, PortalDashboard } from "@estatehub/types";
import { PayOnlineButton } from "@/components/portal/portal-pay";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { DataTable, Pagination } from "@/components/ui/table";
import { useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { enumLabel, formatDate, formatMoney } from "@/lib/format";

function CheckoutNotice() {
  const p = useSearchParams().get("checkout");
  if (p === "success") return <Notice tone="success" title="Payment submitted">Your payment is being confirmed by Stripe. It will show as succeeded once confirmed.</Notice>;
  if (p === "canceled") return <Notice tone="warning">Payment canceled. You have not been charged.</Notice>;
  return null;
}

export default function PortalPaymentsPage() {
  const inv = useListState({}, 12);
  const pay = useListState({}, 12);
  const invoices = useApi<InvoiceDto[]>("/portal/invoices", inv.query);
  const payments = useApi<PaymentDto[]>("/portal/payments", pay.query);
  const { data: dash } = useApi<PortalDashboard>("/portal/dashboard");
  const stripe = dash?.stripeEnabled ?? false;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Payments</h1>
      <Suspense><CheckoutNotice /></Suspense>
      {dash && !stripe && <Notice>Online payment is not enabled for your building. Pay by check or bank transfer; your manager records it here when received.</Notice>}
      <Card>
        <CardHeader title="Invoices" description={dash ? `Current balance ${formatMoney(dash.balance, { cents: true })}` : undefined} />
        <DataTable
          rows={invoices.data}
          loading={invoices.loading}
          error={invoices.error}
          onRetry={invoices.reload}
          rowKey={(i) => i.id}
          columns={[
            { key: "n", header: "Invoice", cell: (i) => <div><p className="font-medium text-slate-900">{i.number}</p><p className="text-xs text-slate-500">{i.description}</p></div> },
            { key: "d", header: "Due", cell: (i) => formatDate(i.dueDate) },
            { key: "a", header: "Amount", align: "right", cell: (i) => <span className="tabular-nums">{formatMoney(i.amount, { cents: true })}</span> },
            { key: "b", header: "Balance", align: "right", cell: (i) => <span className="tabular-nums">{formatMoney(i.balance, { cents: true })}</span> },
            { key: "s", header: "Status", cell: (i) => <StatusBadge status={i.status} /> },
            { key: "p", header: <span className="sr-only">Pay</span>, align: "right", cell: (i) => stripe && ["OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(i.status) ? <PayOnlineButton invoice={i} /> : null },
          ]}
        />
        <Pagination meta={invoices.meta} onPage={inv.setPage} />
      </Card>
      <Card>
        <CardHeader title="Payment history" />
        <DataTable
          rows={payments.data}
          loading={payments.loading}
          error={payments.error}
          onRetry={payments.reload}
          rowKey={(p) => p.id}
          columns={[
            { key: "d", header: "Date", cell: (p) => formatDate(p.paidAt ?? p.createdAt) },
            { key: "i", header: "Invoice", cell: (p) => p.invoice?.number ?? "—" },
            { key: "m", header: "Method", cell: (p) => <span>{enumLabel(p.method)} {p.provider === "STRIPE" && <Badge tone="violet" className="ml-1">Online</Badge>}</span> },
            { key: "a", header: "Amount", align: "right", cell: (p) => <span className="tabular-nums font-medium">{formatMoney(p.amount, { cents: true })}</span> },
            { key: "s", header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
          ]}
        />
        <Pagination meta={payments.meta} onPage={pay.setPage} />
      </Card>
    </div>
  );
}
