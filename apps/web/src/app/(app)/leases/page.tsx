"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LeasesPanel } from "@/components/leases/lease-components";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

function Leases() {
  const params = useSearchParams();
  return (
    <Card>
      <LeasesPanel initialExpiring={params.get("expiring") ?? ""} />
    </Card>
  );
}

export default function LeasesPage() {
  return (
    <>
      <PageHeader title="Leases" description="Lease terms, renewals and expirations." />
      <Suspense>
        <Leases />
      </Suspense>
    </>
  );
}
