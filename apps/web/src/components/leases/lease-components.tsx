"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { LEASE_STATUSES, type LeaseDto } from "@estatehub/types";
import { Can } from "@/components/providers/session-provider";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { usePropertyOptions, useTenantOptions, useUnitOptions } from "@/hooks/use-options";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatMoney } from "@/lib/format";

export interface LeaseDefaults {
  propertyId?: string;
  unitId?: string;
  tenantIds?: string[];
  monthlyRent?: string;
}

function addYear(dateIso: string) {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function LeaseFormModal({ open, onClose, onSaved, defaults }: { open: boolean; onClose: () => void; onSaved: (l: LeaseDto) => void; defaults?: LeaseDefaults }) {
  const toast = useToast();
  const firstOfNextMonth = (() => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  })();
  const [propertyId, setPropertyId] = useState(defaults?.propertyId ?? "");
  const [v, setV] = useState({
    unitId: defaults?.unitId ?? "",
    startDate: firstOfNextMonth,
    endDate: addYear(firstOfNextMonth),
    monthlyRent: defaults?.monthlyRent ?? "",
    securityDeposit: "",
    rentDueDay: "1",
    status: "ACTIVE",
    notes: "",
  });
  const [tenantIds, setTenantIds] = useState<string[]>(defaults?.tenantIds ?? []);
  const properties = usePropertyOptions();
  const units = useUnitOptions(propertyId);
  const tenants = useTenantOptions();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));

  // Prefill rent/deposit from the selected unit.
  useEffect(() => {
    const unit = units.find((u) => u.value === v.unitId)?.unit;
    if (unit) setV((s) => ({ ...s, monthlyRent: s.monthlyRent || unit.marketRent, securityDeposit: s.securityDeposit || unit.securityDeposit }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.unitId, units.length]);

  const { run, pending, error } = useAction(() => api.post<LeaseDto>("/leases", { ...v, tenantIds, primaryTenantId: tenantIds[0], securityDeposit: v.securityDeposit || "0" }));
  const errors = fieldErrors(error);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const saved = await run();
    if (saved) {
      toast.success("Lease created");
      onSaved(saved);
      onClose();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New lease" size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="lease-form" loading={pending}>Create lease</Button></>}>
      <form id="lease-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="Property" required>
            {(p) => <Select {...p} value={propertyId} onChange={(e) => { setPropertyId(e.target.value); setV((s) => ({ ...s, unitId: "", monthlyRent: "", securityDeposit: "" })); }} options={properties} placeholder="Select property" />}
          </Field>
          <Field label="Unit" error={errors.unitId} required>
            {(p) => <Select {...p} value={v.unitId} onChange={set("unitId")} options={units.map(({ value, label }) => ({ value, label }))} placeholder={propertyId ? "Select unit" : "Select a property first"} disabled={!propertyId} />}
          </Field>
          <Field label="Tenants" error={errors.tenantIds} required className="sm:col-span-2" hint="The first tenant is the primary leaseholder.">
            {(p) => (
              <div>
                <Select {...p} value="" onChange={(e) => e.target.value && setTenantIds((ids) => (ids.includes(e.target.value) ? ids : [...ids, e.target.value]))} options={tenants.filter((t) => !tenantIds.includes(t.value))} placeholder="Add a tenant…" />
                {tenantIds.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {tenantIds.map((id, i) => (
                      <span key={id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
                        {tenants.find((t) => t.value === id)?.label.split(" · ")[0] ?? "Tenant"}
                        {i === 0 && <Badge tone="navy" className="ml-1 py-0">Primary</Badge>}
                        <button type="button" onClick={() => setTenantIds((ids) => ids.filter((x) => x !== id))} aria-label="Remove tenant"><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Field>
          <Field label="Start date" error={errors.startDate} required>{(p) => <Input {...p} type="date" value={v.startDate} onChange={(e) => setV((s) => ({ ...s, startDate: e.target.value, endDate: e.target.value ? addYear(e.target.value) : s.endDate }))} />}</Field>
          <Field label="End date" error={errors.endDate} required>{(p) => <Input {...p} type="date" value={v.endDate} onChange={set("endDate")} />}</Field>
          <Field label="Monthly rent ($)" error={errors.monthlyRent} required>{(p) => <Input {...p} inputMode="decimal" value={v.monthlyRent} onChange={set("monthlyRent")} />}</Field>
          <Field label="Security deposit ($)" error={errors.securityDeposit}>{(p) => <Input {...p} inputMode="decimal" value={v.securityDeposit} onChange={set("securityDeposit")} />}</Field>
          <Field label="Rent due day" error={errors.rentDueDay} hint="Day of month (1–28).">{(p) => <Input {...p} type="number" min={1} max={28} value={v.rentDueDay} onChange={set("rentDueDay")} />}</Field>
          <Field label="Status" error={errors.status} hint="Draft leases do not occupy the unit.">{(p) => <Select {...p} value={v.status} onChange={set("status")} options={["ACTIVE", "DRAFT"]} />}</Field>
          <Field label="Notes" error={errors.notes} className="sm:col-span-2">{(p) => <Textarea {...p} value={v.notes} onChange={set("notes")} rows={2} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

export function LeasesPanel({ propertyId, tenantId, initialExpiring }: { propertyId?: string; tenantId?: string; initialExpiring?: string }) {
  const list = useListState({ status: "", propertyId: propertyId ?? "", tenantId: tenantId ?? "", expiringWithinDays: initialExpiring ?? "" }, 25);
  const { data, meta, error, loading, reload } = useApi<LeaseDto[]>("/leases", list.query);
  const [creating, setCreating] = useState(false);

  const columns: Column<LeaseDto>[] = [
    {
      key: "unit",
      header: "Lease",
      cell: (l) => (
        <div>
          <Link href={`/leases/${l.id}`} className="font-medium text-slate-900 hover:text-brand-700">{l.property.name} · Unit {l.unit.unitNumber}</Link>
          <p className="text-xs text-slate-500">{l.tenants.map((t) => t.name).join(", ")}</p>
        </div>
      ),
    },
    { key: "term", header: "Term", cell: (l) => `${formatDate(l.startDate)} – ${formatDate(l.endDate)}` },
    { key: "rent", header: "Rent", align: "right", cell: (l) => <span className="tabular-nums">{formatMoney(l.monthlyRent)}</span> },
    {
      key: "expiry",
      header: "Expires in",
      cell: (l) => (l.daysUntilExpiry === null ? "—" : <Badge tone={l.daysUntilExpiry <= 30 ? "red" : l.daysUntilExpiry <= 90 ? "amber" : "gray"}>{l.daysUntilExpiry} days</Badge>),
    },
    { key: "balance", header: "Balance", align: "right", cell: (l) => <span className={cn("tabular-nums", Number(l.outstandingBalance) > 0 && "text-red-600")}>{formatMoney(l.outstandingBalance, { cents: true })}</span> },
    { key: "status", header: "Status", cell: (l) => <StatusBadge status={l.status} /> },
  ];

  return (
    <>
      {!tenantId && (
        <Toolbar>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search tenant, unit or property" className="sm:max-w-xs sm:flex-1" />
          <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={LEASE_STATUSES} placeholder="All statuses" />
          <FilterSelect
            label="Expiring"
            value={list.filters.expiringWithinDays}
            onChange={(v) => list.setFilter("expiringWithinDays", v)}
            options={[{ value: "30", label: "Expiring in 30 days" }, { value: "60", label: "Expiring in 60 days" }, { value: "90", label: "Expiring in 90 days" }]}
            placeholder="Any end date"
          />
          <div className="sm:ml-auto">
            <Can permission="lease:write"><Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>New lease</Button></Can>
          </div>
        </Toolbar>
      )}
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(l) => l.id} rowHref={(l) => `/leases/${l.id}`} />
      <Pagination meta={meta} onPage={list.setPage} />
      {creating && <LeaseFormModal open onClose={() => setCreating(false)} onSaved={reload} defaults={{ propertyId }} />}
    </>
  );
}
