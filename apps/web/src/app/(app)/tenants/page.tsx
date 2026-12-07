"use client";

import { TenantsPanel } from "@/components/tenants/tenant-components";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

export default function TenantsPage() {
  return (
    <>
      <PageHeader title="Tenants" description="Your tenant directory: contacts, leases, balances and portal access." />
      <Card>
        <TenantsPanel />
      </Card>
    </>
  );
}
