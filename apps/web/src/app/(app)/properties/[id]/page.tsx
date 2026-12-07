"use client";

import { use, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, ImagePlus, MapPin, Pencil, Star, Trash2 } from "lucide-react";
import type { FinancialSummary, PropertyDetail } from "@estatehub/types";
import { TrendAreaChart, CHART_COLORS } from "@/components/charts/charts";
import { DocumentsPanel } from "@/components/documents/document-components";
import { ExpensesPanel, InvoicesPanel } from "@/components/finance/finance-components";
import { MaintenanceTable } from "@/components/maintenance/maintenance-components";
import { PropertyLocationMap } from "@/components/maps/property-location-map";
import { PropertyThumb } from "@/components/properties/property-thumb";
import { useSession } from "@/components/providers/session-provider";
import { TenantsPanel } from "@/components/tenants/tenant-components";
import { UnitsPanel } from "@/components/units/units-panel";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { PageHeader, StatCard, Tabs } from "@/components/ui/misc";
import { AsyncContent, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { enumLabel, formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/format";

const TABS = ["overview", "units", "tenants", "financials", "maintenance", "documents", "map"] as const;
type Tab = (typeof TABS)[number];

function Gallery({ property, canEdit, onChanged }: { property: PropertyDetail; canEdit: boolean; onChanged: () => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("files", f));
    setUploading(true);
    try {
      await api.upload(`/properties/${property.id}/images`, form);
      toast.success("Photos uploaded");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast.success(msg);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Card>
      <CardHeader
        title="Photos"
        description={`${property.images.length} photo${property.images.length === 1 ? "" : "s"}`}
        actions={canEdit && (
          <>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            <Button size="sm" variant="secondary" icon={<ImagePlus className="h-3.5 w-3.5" />} loading={uploading} onClick={() => input.current?.click()}>Upload</Button>
          </>
        )}
      />
      <CardBody>
        {property.images.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {property.images.map((img) => (
              <div key={img.id} className="group relative overflow-hidden rounded-lg border border-slate-200">
                <PropertyThumb src={img.url} alt={img.caption ?? property.name} className="aspect-[4/3] w-full" />
                {img.isPrimary && <Badge tone="green" className="absolute left-2 top-2 bg-white/95">Primary</Badge>}
                {canEdit && (
                  <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    {!img.isPrimary && (
                      <button type="button" className="rounded-md bg-white/95 p-1.5 text-slate-600 shadow hover:text-amber-600" aria-label="Make primary photo" onClick={() => act(() => api.post(`/properties/${property.id}/images/${img.id}/primary`), "Primary photo updated")}>
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button type="button" className="rounded-md bg-white/95 p-1.5 text-slate-600 shadow hover:text-red-600" aria-label="Delete photo" onClick={() => act(() => api.delete(`/properties/${property.id}/images/${img.id}`), "Photo deleted")}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">No photos yet.</p>
        )}
      </CardBody>
    </Card>
  );
}

function FinancialsTab({ propertyId }: { propertyId: string }) {
  const summary = useApi<FinancialSummary>("/financials/summary", { propertyId, months: 12 });
  return (
    <div className="space-y-6">
      <AsyncContent state={summary} loading={<LoadingBlock />}>
        {(s) => (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard label="Scheduled rent" value={formatMoney(s.scheduledRent)} tone="positive" />
              <StatCard label={`Collected (${s.periodLabel})`} value={formatMoney(s.collected)} tone="positive" />
              <StatCard label="Outstanding" value={formatMoney(s.outstanding)} tone={Number(s.outstanding) > 0 ? "negative" : "default"} />
              <StatCard label="Operating expenses" value={formatMoney(s.operatingExpenses)} />
              <StatCard label="Net operating income" value={formatMoney(s.netOperatingIncome)} tone={Number(s.netOperatingIncome) >= 0 ? "positive" : "negative"} hint="This month, cash basis" />
            </div>
            <Card>
              <CardHeader title="Revenue & expenses" description="Last 12 months" />
              <CardBody>
                <TrendAreaChart data={s.monthly} series={[{ key: "collected", label: "Collected", color: CHART_COLORS.green }, { key: "expenses", label: "Expenses", color: CHART_COLORS.slate }, { key: "noi", label: "NOI", color: CHART_COLORS.navy }]} />
              </CardBody>
            </Card>
          </>
        )}
      </AsyncContent>
      <Card>
        <CardHeader title="Invoices" />
        <InvoicesPanel propertyId={propertyId} />
      </Card>
      <Card>
        <CardHeader title="Expenses" />
        <ExpensesPanel propertyId={propertyId} />
      </Card>
    </div>
  );
}

export default function PropertyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const { can } = useSession();
  const state = useApi<PropertyDetail>(`/properties/${id}`);
  const initialTab = (search.get("tab") as Tab) ?? "overview";
  const [tab, setTabState] = useState<Tab>(TABS.includes(initialTab) ? initialTab : "overview");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const setTab = (t: string) => {
    setTabState(t as Tab);
    router.replace(`/properties/${id}?tab=${t}`, { scroll: false });
  };

  return (
    <AsyncContent state={state}>
      {(p) => (
        <>
          <PageHeader
            breadcrumbs={[{ label: "Properties", href: "/properties" }, { label: p.name }]}
            title={
              <span className="flex items-center gap-3">
                {p.name} <StatusBadge status={p.status} />
              </span>
            }
            description={
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {p.addressLine1}{p.addressLine2 ? `, ${p.addressLine2}` : ""}, {p.city}, {p.state} {p.postalCode} · {enumLabel(p.type)}
              </span>
            }
            actions={
              <>
                {can("property:write") && !p.archivedAt && <ButtonLink href={`/properties/${p.id}/edit`} variant="secondary" icon={<Pencil className="h-4 w-4" />}>Edit</ButtonLink>}
                {can("property:archive") &&
                  (p.archivedAt ? (
                    <Button variant="secondary" icon={<ArchiveRestore className="h-4 w-4" />} onClick={async () => { try { await api.post(`/properties/${p.id}/restore`); toast.success("Property restored"); state.reload(); } catch (e) { toast.error(errorMessage(e)); } }}>Restore</Button>
                  ) : (
                    <Button variant="secondary" icon={<Archive className="h-4 w-4" />} onClick={() => setConfirmArchive(true)}>Archive</Button>
                  ))}
              </>
            }
          />
          {p.archivedAt && <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">This property was archived on {formatDate(p.archivedAt)}. Its history is preserved; restore it to make changes.</div>}

          <Tabs
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: "Overview" },
              { id: "units", label: "Units", count: p.stats.unitCount },
              { id: "tenants", label: "Tenants" },
              { id: "financials", label: "Financials" },
              { id: "maintenance", label: "Maintenance", count: p.stats.openMaintenance || undefined },
              { id: "documents", label: "Documents" },
              { id: "map", label: "Map" },
            ]}
          />
          <div className="mt-6">
            {tab === "overview" && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <StatCard label="Units" value={p.stats.unitCount} hint={`${p.stats.vacantUnits} vacant`} />
                  <StatCard label="Occupancy" value={formatPercent(p.stats.occupancyRate)} tone={p.stats.occupancyRate >= 90 ? "positive" : "warning"} />
                  <StatCard label="Monthly rent" value={formatMoney(p.stats.monthlyRent)} tone="positive" hint={`Market ${formatMoney(p.stats.marketRent)}`} />
                  <StatCard label="Outstanding" value={formatMoney(p.stats.outstandingBalance)} tone={Number(p.stats.outstandingBalance) > 0 ? "negative" : "default"} />
                </div>
                <div className="grid gap-6 lg:grid-cols-5">
                  <Card className="lg:col-span-3">
                    <CardHeader title="Property details" />
                    <CardBody className="space-y-5">
                      {p.description && <p className="text-sm text-slate-600">{p.description}</p>}
                      <DescriptionList
                        columns={3}
                        items={[
                          { label: "Type", value: enumLabel(p.type) },
                          { label: "Year built", value: p.yearBuilt ?? "—" },
                          { label: "Building size", value: p.totalSqft ? `${formatNumber(p.totalSqft)} sq ft` : "—" },
                          { label: "Lot size", value: p.lotSizeSqft ? `${formatNumber(p.lotSizeSqft)} sq ft` : "—" },
                          { label: "Purchase price", value: formatMoney(p.purchasePrice) },
                          { label: "Purchase date", value: formatDate(p.purchaseDate) },
                          { label: "Current value", value: formatMoney(p.currentValue) },
                          { label: "Coordinates", value: p.location ? `${p.location.latitude.toFixed(5)}, ${p.location.longitude.toFixed(5)}` : <button type="button" className="text-amber-700 underline" onClick={() => setTab("map")}>Missing – set location</button> },
                          { label: "Boundary", value: p.boundary ? "User-drawn (unverified)" : "Not drawn" },
                        ]}
                      />
                    </CardBody>
                  </Card>
                  <div className="lg:col-span-2">
                    <Gallery property={p} canEdit={can("property:write") && !p.archivedAt} onChanged={state.reload} />
                  </div>
                </div>
              </div>
            )}
            {tab === "units" && <Card><UnitsPanel propertyId={p.id} /></Card>}
            {tab === "tenants" && <Card><TenantsPanel propertyId={p.id} /></Card>}
            {tab === "financials" && <FinancialsTab propertyId={p.id} />}
            {tab === "maintenance" && <Card><MaintenanceTable propertyId={p.id} /></Card>}
            {tab === "documents" && <Card><DocumentsPanel links={{ propertyId: p.id }} /></Card>}
            {tab === "map" && (
              <Card>
                <CardBody>
                  <PropertyLocationMap property={p} canEditBoundary={can("property:boundary") && !p.archivedAt} canEditLocation={can("property:write") && !p.archivedAt} onChanged={state.reload} />
                </CardBody>
              </Card>
            )}
          </div>

          <ConfirmDialog
            open={confirmArchive}
            onClose={() => setConfirmArchive(false)}
            title={`Archive ${p.name}?`}
            confirmLabel="Archive property"
            onConfirm={async () => {
              await api.post(`/properties/${p.id}/archive`);
              toast.success("Property archived");
              state.reload();
            }}
          >
            Archived properties are hidden from lists and the map, but all units, leases, payments and documents are kept. Properties with active leases cannot be archived.
          </ConfirmDialog>
        </>
      )}
    </AsyncContent>
  );
}
