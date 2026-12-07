"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import type { CheckoutResult, InvoiceDto } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";

/** Starts Stripe Checkout for an invoice. Only rendered when Stripe is configured. */
export function PayOnlineButton({ invoice, size = "sm" }: { invoice: InvoiceDto; size?: "sm" | "md" }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  return (
    <Button
      size={size}
      variant="success"
      icon={<CreditCard className="h-3.5 w-3.5" />}
      loading={pending}
      onClick={async () => {
        setPending(true);
        try {
          const res = await api.post<CheckoutResult>(`/portal/invoices/${invoice.id}/checkout`);
          if (res.checkoutUrl) window.location.href = res.checkoutUrl;
        } catch (err) {
          toast.error(errorMessage(err));
          setPending(false);
        }
      }}
    >
      Pay online
    </Button>
  );
}
