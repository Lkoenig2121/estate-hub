"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { VendorDto } from "@estatehub/types";
import { VendorFormModal, WorkOrdersTable } from "@/components/maintenance/work-order-components";
import { Can, useSession } from "@/components/providers/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/form";
import { PageHeader, Tabs } from "@/components/ui/misc";
import { DataTable } from "@/components/ui/table";
import { useApi } from "@/hooks/use-api";
import { formatMoney } from "@/lib/format";

function Vendors() {
  const [showInactive, setShowInactive] = useState(false);
  const { data, error, loading, reload } = useApi<VendorDto[]>("/vendors", { includeInactive: showInactive ? "true" : undefined });
  const [editing, setEditing] = useState<VendorDto | "new" | null>(null);
  const { can } = useSession();
  return (
    <Card>
      <CardHeader
        title="Vendors & technicians"
        actions={
          <>
            <Checkbox label="Show inactive" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            <Can permission="vendor:write"><Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>Add vendor</Button></Can>
          </>
        }
      />
      <DataTable
        rows={data}
        loading={loading}
        error={error}
        onRetry={reload}
        rowKey={(v) => v.id}
        columns={[
          { key: "n", header: "Vendor", cell: (v) => <div><p className="font-medium text-slate-900">{v.name}</p><p className="text-xs text-slate-500">{v.company}</p></div> },
          { key: "t", header: "Trade", cell: (v) => v.trade },
          { key: "c", header: "Contact", cell: (v) => <div className="text-xs"><p>{v.email ?? "—"}</p><p className="text-slate-500">{v.phone ?? ""}</p></div> },
          { key: "r", header: "Rate", align: "right", cell: (v) => (v.hourlyRate ? `${formatMoney(v.hourlyRate)}/hr` : "—") },
          { key: "o", header: "Open orders", align: "right", cell: (v) => v.openWorkOrders },
          { key: "s", header: "Status", cell: (v) => <Badge tone={v.isActive ? "green" : "gray"}>{v.isActive ? "Active" : "Inactive"}</Badge> },
          { key: "a", header: <span className="sr-only">Actions</span>, align: "right", cell: (v) => can("vendor:write") && <Button size="sm" variant="ghost" onClick={() => setEditing(v)}>Edit</Button> },
        ]}
      />
      {editing && <VendorFormModal vendor={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </Card>
  );
}

export default function WorkOrdersPage() {
  const [tab, setTab] = useState("orders");
  return (
    <>
      <PageHeader title="Work orders" description="Jobs issued to vendors. Completing a work order with an actual cost books a repairs expense automatically." />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "orders", label: "Work orders" }, { id: "vendors", label: "Vendors" }]} />
      <div className="mt-4">{tab === "orders" ? <Card><WorkOrdersTable /></Card> : <Vendors />}</div>
    </>
  );
}
