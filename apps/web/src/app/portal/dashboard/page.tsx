"use client";

import Link from "next/link";
import { CalendarClock, KeyRound, Receipt, Wrench } from "lucide-react";
import type { PortalDashboard } from "@estatehub/types";
import { PayOnlineButton } from "@/components/portal/portal-pay";
import { useSession } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice, StatCard } from "@/components/ui/misc";
import { AsyncContent, EmptyState } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { formatDate, formatMoney } from "@/lib/format";

export default function PortalDashboardPage() {
  const { session } = useSession();
  const state = useApi<PortalDashboard>("/portal/dashboard");
  return (
    <AsyncContent state={state}>
      {(d) => (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Welcome home, {session.user.firstName}</h1>
            <p className="mt-1 text-sm text-slate-500">{d.property ? `${d.property.name} · Unit ${d.lease?.unit.unitNumber} · ${d.property.address}` : "You don't have an active lease yet."}</p>
          </div>
          {d.lease?.daysUntilExpiry !== null && d.lease && d.lease.daysUntilExpiry !== null && d.lease.daysUntilExpiry <= 60 && (
            <Notice tone="warning" title={`Your lease ends in ${d.lease.daysUntilExpiry} days`}>Contact your property manager about renewing before {formatDate(d.lease.endDate)}.</Notice>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Current balance" value={formatMoney(d.balance, { cents: true })} tone={Number(d.balance) > 0 ? "negative" : "positive"} icon={<Receipt className="h-4 w-4" />} href="/portal/payments" />
            <StatCard label="Monthly rent" value={formatMoney(d.lease?.monthlyRent, { cents: true })} icon={<KeyRound className="h-4 w-4" />} hint={d.lease ? `Due on day ${d.lease.rentDueDay}` : undefined} href="/portal/lease" />
            <StatCard label="Open requests" value={d.openRequests} icon={<Wrench className="h-4 w-4" />} href="/portal/maintenance" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Next payment" />
              <CardBody>
                {d.nextInvoice ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-2xl font-semibold tabular-nums">{formatMoney(d.nextInvoice.balance, { cents: true })}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><CalendarClock className="h-4 w-4" /> Due {formatDate(d.nextInvoice.dueDate)} · {d.nextInvoice.description}</p>
                      <div className="mt-2"><StatusBadge status={d.nextInvoice.status} /></div>
                    </div>
                    {d.stripeEnabled ? <PayOnlineButton invoice={d.nextInvoice} size="md" /> : <p className="max-w-[220px] text-xs text-slate-500">Pay by check or bank transfer as agreed with your property manager. Online payment is not enabled.</p>}
                  </div>
                ) : (
                  <EmptyState title="You're all paid up" description="No open invoices." />
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Recent payments" actions={<Link href="/portal/payments" className="text-xs font-medium text-brand-600">View all</Link>} />
              {d.recentPayments.length ? (
                <ul className="divide-y divide-slate-100">
                  {d.recentPayments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <span>{formatDate(p.paidAt ?? p.createdAt)} · {p.invoice?.number}</span>
                      <span className="flex items-center gap-3"><span className="tabular-nums font-medium text-emerald-700">{formatMoney(p.amount, { cents: true })}</span><StatusBadge status={p.status} /></span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No payments yet" />
              )}
            </Card>
          </div>
          <Card>
            <CardBody className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Something need fixing?</p>
                <p className="text-sm text-slate-500">Submit a maintenance request with photos and track it here.</p>
              </div>
              <ButtonLink href="/portal/maintenance?new=1" icon={<Wrench className="h-4 w-4" />}>Request maintenance</ButtonLink>
            </CardBody>
          </Card>
        </div>
      )}
    </AsyncContent>
  );
}
