"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Plus, UserCheck } from "lucide-react";
import { TENANT_STATUSES, type TenantDto } from "@estatehub/types";
import { Can } from "@/components/providers/session-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { Avatar, FilterSelect, SearchInput, Toolbar } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatMoney } from "@/lib/format";

export function TenantFormModal({ open, onClose, onSaved, tenant }: { open: boolean; onClose: () => void; onSaved: (t: TenantDto) => void; tenant?: TenantDto }) {
  const toast = useToast();
  const [v, setV] = useState(() => ({
    firstName: tenant?.firstName ?? "",
    lastName: tenant?.lastName ?? "",
    email: tenant?.email ?? "",
    phone: tenant?.phone ?? "",
    dateOfBirth: tenant?.dateOfBirth ?? "",
    emergencyContactName: tenant?.emergencyContactName ?? "",
    emergencyContactPhone: tenant?.emergencyContactPhone ?? "",
    status: tenant?.status ?? "ACTIVE",
    notes: tenant?.notes ?? "",
  }));
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => (tenant ? api.patch<TenantDto>(`/tenants/${tenant.id}`, v) : api.post<TenantDto>("/tenants", v)));
  const errors = fieldErrors(error);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const saved = await run();
    if (saved) {
      toast.success(tenant ? "Tenant updated" : "Tenant added");
      onSaved(saved);
      onClose();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={tenant ? "Edit tenant" : "Add tenant"} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="tenant-form" loading={pending}>Save</Button></>}>
      <form id="tenant-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="First name" error={errors.firstName} required>{(p) => <Input {...p} value={v.firstName} onChange={set("firstName")} />}</Field>
          <Field label="Last name" error={errors.lastName} required>{(p) => <Input {...p} value={v.lastName} onChange={set("lastName")} />}</Field>
          <Field label="Email" error={errors.email} required>{(p) => <Input {...p} type="email" value={v.email} onChange={set("email")} />}</Field>
          <Field label="Phone" error={errors.phone}>{(p) => <Input {...p} type="tel" value={v.phone} onChange={set("phone")} />}</Field>
          <Field label="Date of birth" error={errors.dateOfBirth}>{(p) => <Input {...p} type="date" value={v.dateOfBirth} onChange={set("dateOfBirth")} />}</Field>
          <Field label="Status" error={errors.status}>{(p) => <Select {...p} value={v.status} onChange={set("status")} options={TENANT_STATUSES} />}</Field>
          <Field label="Emergency contact" error={errors.emergencyContactName}>{(p) => <Input {...p} value={v.emergencyContactName} onChange={set("emergencyContactName")} />}</Field>
          <Field label="Emergency phone" error={errors.emergencyContactPhone}>{(p) => <Input {...p} type="tel" value={v.emergencyContactPhone} onChange={set("emergencyContactPhone")} />}</Field>
          <Field label="Notes" error={errors.notes} className="sm:col-span-2">{(p) => <Textarea {...p} value={v.notes} onChange={set("notes")} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

export function TenantsPanel({ propertyId }: { propertyId?: string }) {
  const list = useListState({ status: "", propertyId: propertyId ?? "" }, 25);
  const { data, meta, error, loading, reload } = useApi<TenantDto[]>("/tenants", list.query);
  const [creating, setCreating] = useState(false);

  const columns: Column<TenantDto>[] = [
    {
      key: "name",
      header: "Tenant",
      cell: (t) => (
        <div className="flex items-center gap-3">
          <Avatar name={t.fullName} />
          <div>
            <Link href={`/tenants/${t.id}`} className="font-medium text-slate-900 hover:text-brand-700">{t.fullName}</Link>
            <p className="text-xs text-slate-500">{t.email}</p>
          </div>
        </div>
      ),
    },
    { key: "phone", header: "Phone", cell: (t) => t.phone ?? "—" },
    {
      key: "unit",
      header: "Property / unit",
      cell: (t) => (t.currentLease ? <span>{t.currentLease.property.name} · Unit {t.currentLease.unit.unitNumber}</span> : <span className="text-slate-400">No active lease</span>),
    },
    { key: "lease", header: "Lease ends", cell: (t) => formatDate(t.currentLease?.endDate) },
    { key: "balance", header: "Balance", align: "right", cell: (t) => <span className={cn("tabular-nums", Number(t.outstandingBalance) > 0 ? "font-medium text-red-600" : "text-slate-500")}>{formatMoney(t.outstandingBalance, { cents: true })}</span> },
    { key: "portal", header: "Portal", cell: (t) => (t.hasPortalAccount ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><UserCheck className="h-3.5 w-3.5" /> Active</span> : <span className="text-xs text-slate-400">Not invited</span>) },
    { key: "status", header: "Status", cell: (t) => <StatusBadge status={t.status} /> },
  ];

  return (
    <>
      <Toolbar>
        <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search name, email or phone" className="sm:max-w-xs sm:flex-1" />
        <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={TENANT_STATUSES} placeholder="All statuses" />
        <div className="sm:ml-auto">
          <Can permission="tenant:write"><Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>Add tenant</Button></Can>
        </div>
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(t) => t.id} rowHref={(t) => `/tenants/${t.id}`} />
      <Pagination meta={meta} onPage={list.setPage} />
      {creating && <TenantFormModal open onClose={() => setCreating(false)} onSaved={reload} />}
    </>
  );
}
