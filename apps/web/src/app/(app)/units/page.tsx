"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { UnitsPanel } from "@/components/units/units-panel";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

function Units() {
  const params = useSearchParams();
  return (
    <Card>
      <UnitsPanel initialStatus={params.get("status") ?? ""} />
    </Card>
  );
}

export default function UnitsPage() {
  return (
    <>
      <PageHeader title="Units" description="Rental units across all properties, with availability and current leases." />
      <Suspense>
        <Units />
      </Suspense>
    </>
  );
}
