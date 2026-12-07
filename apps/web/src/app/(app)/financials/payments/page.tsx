"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { PaymentsConfig } from "@estatehub/types";
import { InvoicesPanel, PaymentsPanel } from "@/components/finance/finance-components";
import { Card } from "@/components/ui/card";
import { Notice, PageHeader, Tabs } from "@/components/ui/misc";
import { useApi } from "@/hooks/use-api";

function CheckoutBanner() {
  const params = useSearchParams();
  const result = params.get("checkout");
  if (result === "success") return <Notice tone="success" title="Checkout completed">Stripe will confirm the payment shortly; it is marked succeeded only after Stripe&apos;s webhook arrives.</Notice>;
  if (result === "canceled") return <Notice tone="warning">Checkout was canceled. No payment was taken.</Notice>;
  return null;
}

export default function PaymentsPage() {
  const [tab, setTab] = useState("invoices");
  const { data: config } = useApi<PaymentsConfig>("/payments/config");
  return (
    <>
      <PageHeader title="Rent & payments" description="Invoices, payment records and collection status." />
      <div className="mb-4 space-y-3">
        <Suspense><CheckoutBanner /></Suspense>
        {config && !config.stripeEnabled && (
          <Notice title="Online payments are not enabled">
            Payments recorded here document money received outside EstateHub. Set <code className="rounded bg-white/70 px-1 text-xs">STRIPE_SECRET_KEY</code> and <code className="rounded bg-white/70 px-1 text-xs">STRIPE_WEBHOOK_SECRET</code> to collect rent online with Stripe Checkout.
          </Notice>
        )}
      </div>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "invoices", label: "Invoices" }, { id: "payments", label: "Payment history" }]} />
      <Card className="mt-4">{tab === "invoices" ? <InvoicesPanel /> : <PaymentsPanel />}</Card>
    </>
  );
}
