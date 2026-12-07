"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CalendarPlus, CreditCard, Plus, Trash2 } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type ExpenseDto,
  type InvoiceDto,
  type PaymentDto,
  type PaymentsConfig,
} from "@estatehub/types";
import { Can, useSession } from "@/components/providers/session-provider";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { FilterSelect, Notice, SearchInput, Toolbar } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { usePropertyOptions, useUnitOptions, useVendorOptions } from "@/hooks/use-options";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { enumLabel, formatDate, formatMoney, todayIso } from "@/lib/format";

// ───────────────────────────── Record payment ─────────────────────────────

export function RecordPaymentModal({ invoice, onClose, onSaved }: { invoice: InvoiceDto; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ amount: invoice.balance, method: "BANK_TRANSFER", paidAt: todayIso(), reference: "", notes: "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => api.post<PaymentDto>("/payments", { ...v, invoiceId: invoice.id }));
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success("Payment recorded");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={`Record payment · ${invoice.number}`} description={`${invoice.description} · balance ${formatMoney(invoice.balance, { cents: true })}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="payment-form" variant="success" loading={pending}>Record payment</Button></>}>
      <form id="payment-form" onSubmit={submit} className="space-y-4" noValidate>
        <Notice>This records money already received outside EstateHub (cash, check or bank transfer). It does not charge the tenant.</Notice>
        <FormGrid>
          <Field label="Amount ($)" error={errors.amount} required>{(p) => <Input {...p} inputMode="decimal" value={v.amount} onChange={set("amount")} />}</Field>
          <Field label="Method" error={errors.method} required>{(p) => <Select {...p} value={v.method} onChange={set("method")} options={PAYMENT_METHODS.filter((m) => m !== "CARD" && m !== "ACH")} />}</Field>
          <Field label="Date received" error={errors.paidAt} required>{(p) => <Input {...p} type="date" max={todayIso()} value={v.paidAt} onChange={set("paidAt")} />}</Field>
          <Field label="Reference" error={errors.reference} hint="Check number or transfer ID">{(p) => <Input {...p} value={v.reference} onChange={set("reference")} />}</Field>
          <Field label="Notes" error={errors.notes} className="sm:col-span-2">{(p) => <Textarea {...p} value={v.notes} onChange={set("notes")} rows={2} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

// ───────────────────────────── Invoices ─────────────────────────────

export function InvoiceFormModal({ onClose, onSaved, defaults }: { onClose: () => void; onSaved: () => void; defaults?: { propertyId?: string; leaseId?: string; tenantId?: string } }) {
  const toast = useToast();
  const properties = usePropertyOptions();
  const [v, setV] = useState({ propertyId: defaults?.propertyId ?? "", unitId: "", description: "", amount: "", dueDate: todayIso() });
  const units = useUnitOptions(v.propertyId);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => api.post<InvoiceDto>("/invoices", { ...v, leaseId: defaults?.leaseId, tenantId: defaults?.tenantId }));
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success("Invoice created");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title="New invoice" description="One-off charge such as a late fee, utility reimbursement or repair chargeback." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="invoice-form" loading={pending}>Create invoice</Button></>}>
      <form id="invoice-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          {!defaults?.leaseId && (
            <>
              <Field label="Property" error={errors.propertyId} required>{(p) => <Select {...p} value={v.propertyId} onChange={set("propertyId")} options={properties} placeholder="Select property" />}</Field>
              <Field label="Unit" error={errors.unitId}>{(p) => <Select {...p} value={v.unitId} onChange={set("unitId")} options={units.map(({ value, label }) => ({ value, label }))} placeholder="Whole property" />}</Field>
            </>
          )}
          <Field label="Description" error={errors.description} required className="sm:col-span-2">{(p) => <Input {...p} value={v.description} onChange={set("description")} placeholder="Late fee – December" />}</Field>
          <Field label="Amount ($)" error={errors.amount} required>{(p) => <Input {...p} inputMode="decimal" value={v.amount} onChange={set("amount")} />}</Field>
          <Field label="Due date" error={errors.dueDate} required>{(p) => <Input {...p} type="date" value={v.dueDate} onChange={set("dueDate")} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

export function GenerateInvoicesModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const d = new Date();
  const [period, setPeriod] = useState(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  const { run, pending, error } = useAction(() => api.post<{ created: number }>("/invoices/generate", { period: `${period}-01` }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await run();
    if (res) {
      toast.success(res.created ? `Created ${res.created} rent invoice(s)` : "All active leases already have an invoice for that month");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title="Generate rent invoices" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="gen-form" loading={pending}>Generate</Button></>}>
      <form id="gen-form" onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-600">Creates one invoice per active lease for the selected month, due on each lease&apos;s rent due day. Leases that already have an invoice are skipped.</p>
        <Field label="Billing month" required>{(p) => <Input {...p} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />}</Field>
        <FormError error={error} />
      </form>
    </Modal>
  );
}

export function InvoicesPanel({ propertyId, tenantId, leaseId, compact }: { propertyId?: string; tenantId?: string; leaseId?: string; compact?: boolean }) {
  const toast = useToast();
  const { can } = useSession();
  const list = useListState({ status: "", propertyId: propertyId ?? "", tenantId: tenantId ?? "", leaseId: leaseId ?? "" }, compact ? 10 : 25);
  const { data, meta, error, loading, reload } = useApi<InvoiceDto[]>("/invoices", list.query);
  const { data: config } = useApi<PaymentsConfig>("/payments/config");
  const [paying, setPaying] = useState<InvoiceDto | null>(null);
  const [voiding, setVoiding] = useState<InvoiceDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const payable = (i: InvoiceDto) => ["OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(i.status);

  const checkout = async (i: InvoiceDto) => {
    try {
      const res = await api.post<{ checkoutUrl: string | null }>("/payments/checkout", { invoiceId: i.id });
      if (res.checkoutUrl) window.location.href = res.checkoutUrl;
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const columns: Column<InvoiceDto>[] = [
    { key: "number", header: "Invoice", cell: (i) => <div><p className="font-medium text-slate-900">{i.number}</p><p className="max-w-[260px] truncate text-xs text-slate-500">{i.description}</p></div> },
    ...(compact ? [] : [{ key: "tenant", header: "Tenant", cell: (i: InvoiceDto) => (i.tenant ? <Link href={`/tenants/${i.tenant.id}`} className="hover:text-brand-700">{i.tenant.name}</Link> : "—") }]),
    ...(propertyId || compact ? [] : [{ key: "property", header: "Property", cell: (i: InvoiceDto) => `${i.property.name}${i.unit ? ` · ${i.unit.unitNumber}` : ""}` }]),
    { key: "due", header: "Due", cell: (i) => formatDate(i.dueDate) },
    { key: "amount", header: "Amount", align: "right", cell: (i) => <span className="tabular-nums">{formatMoney(i.amount, { cents: true })}</span> },
    { key: "balance", header: "Balance", align: "right", cell: (i) => <span className={cn("tabular-nums", Number(i.balance) > 0 && i.status !== "VOID" ? "font-medium text-red-600" : "text-slate-400")}>{formatMoney(i.balance, { cents: true })}</span> },
    { key: "status", header: "Status", cell: (i) => <StatusBadge status={i.status} /> },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (i) =>
        can("finance:write") && payable(i) ? (
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => setPaying(i)}>Record payment</Button>
            {config?.stripeEnabled && <Button size="sm" variant="ghost" icon={<CreditCard className="h-3.5 w-3.5" />} onClick={() => checkout(i)} title="Collect online with Stripe Checkout">Stripe</Button>}
            {Number(i.amountPaid) === 0 && <Button size="sm" variant="ghost" onClick={() => setVoiding(i)}>Void</Button>}
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <Toolbar>
        {!compact && <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search invoice #, description, tenant" className="sm:max-w-xs sm:flex-1" />}
        <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={INVOICE_STATUSES} placeholder="All statuses" />
        <div className="flex gap-2 sm:ml-auto">
          <Can permission="finance:write">
            {!compact && <Button size="sm" variant="secondary" icon={<CalendarPlus className="h-3.5 w-3.5" />} onClick={() => setGenerating(true)}>Generate rent</Button>}
            <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>New invoice</Button>
          </Can>
        </div>
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(i) => i.id} />
      <Pagination meta={meta} onPage={list.setPage} />
      {paying && <RecordPaymentModal invoice={paying} onClose={() => setPaying(null)} onSaved={reload} />}
      {creating && <InvoiceFormModal onClose={() => setCreating(false)} onSaved={reload} defaults={{ propertyId, leaseId, tenantId }} />}
      {generating && <GenerateInvoicesModal onClose={() => setGenerating(false)} onSaved={reload} />}
      <ConfirmDialog open={Boolean(voiding)} onClose={() => setVoiding(null)} title="Void invoice?" confirmLabel="Void invoice" onConfirm={async () => { await api.post(`/invoices/${voiding!.id}/void`); toast.success("Invoice voided"); reload(); }}>
        {voiding?.number} for {formatMoney(voiding?.amount, { cents: true })} will no longer be collectible. This is recorded in the audit log.
      </ConfirmDialog>
    </>
  );
}

// ───────────────────────────── Payments ─────────────────────────────

export function PaymentsPanel({ propertyId, tenantId, leaseId, compact }: { propertyId?: string; tenantId?: string; leaseId?: string; compact?: boolean }) {
  const list = useListState({ status: "", method: "", propertyId: propertyId ?? "", tenantId: tenantId ?? "", leaseId: leaseId ?? "" }, compact ? 10 : 25);
  const { data, meta, error, loading, reload } = useApi<PaymentDto[]>("/payments", list.query);
  const columns: Column<PaymentDto>[] = [
    { key: "date", header: "Date", cell: (p) => formatDate(p.paidAt ?? p.createdAt) },
    ...(compact ? [] : [{ key: "tenant", header: "Tenant", cell: (p: PaymentDto) => (p.tenant ? <Link href={`/tenants/${p.tenant.id}`} className="hover:text-brand-700">{p.tenant.name}</Link> : "—") }]),
    ...(propertyId || compact ? [] : [{ key: "property", header: "Property", cell: (p: PaymentDto) => p.property.name }]),
    { key: "invoice", header: "Invoice", cell: (p) => p.invoice?.number ?? "—" },
    { key: "method", header: "Method", cell: (p) => <span>{enumLabel(p.method)} <Badge tone={p.provider === "STRIPE" ? "violet" : "gray"} className="ml-1">{p.provider === "STRIPE" ? "Stripe" : "Recorded"}</Badge></span> },
    { key: "reference", header: "Reference", cell: (p) => <span className="text-xs text-slate-500">{p.reference ?? "—"}</span> },
    { key: "amount", header: "Amount", align: "right", cell: (p) => <span className={cn("tabular-nums font-medium", p.status === "SUCCEEDED" ? "text-emerald-700" : "text-slate-500")}>{formatMoney(p.amount, { cents: true })}</span> },
    { key: "status", header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
  ];
  return (
    <>
      <Toolbar>
        {!compact && <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search reference, invoice, tenant" className="sm:max-w-xs sm:flex-1" />}
        <FilterSelect label="Status" value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={PAYMENT_STATUSES} placeholder="All statuses" />
        <FilterSelect label="Method" value={list.filters.method} onChange={(v) => list.setFilter("method", v)} options={PAYMENT_METHODS} placeholder="All methods" />
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(p) => p.id} />
      <Pagination meta={meta} onPage={list.setPage} />
    </>
  );
}

// ───────────────────────────── Expenses ─────────────────────────────

export function ExpenseFormModal({ expense, onClose, onSaved, propertyId }: { expense?: ExpenseDto; onClose: () => void; onSaved: () => void; propertyId?: string }) {
  const toast = useToast();
  const properties = usePropertyOptions();
  const vendors = useVendorOptions();
  const [v, setV] = useState({
    propertyId: expense?.property.id ?? propertyId ?? "",
    unitId: expense?.unit?.id ?? "",
    vendorId: expense?.vendor?.id ?? "",
    category: expense?.category ?? "REPAIRS_MAINTENANCE",
    amount: expense?.amount ?? "",
    incurredOn: expense?.incurredOn ?? todayIso(),
    description: expense?.description ?? "",
  });
  const units = useUnitOptions(v.propertyId);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => (expense ? api.patch(`/expenses/${expense.id}`, v) : api.post("/expenses", v)));
  const errors = fieldErrors(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) {
      toast.success(expense ? "Expense updated" : "Expense recorded");
      onSaved();
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={expense ? "Edit expense" : "Record expense"} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="expense-form" loading={pending}>Save</Button></>}>
      <form id="expense-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid>
          <Field label="Property" error={errors.propertyId} required>{(p) => <Select {...p} value={v.propertyId} onChange={set("propertyId")} options={properties} placeholder="Select property" />}</Field>
          <Field label="Unit" error={errors.unitId}>{(p) => <Select {...p} value={v.unitId} onChange={set("unitId")} options={units.map(({ value, label }) => ({ value, label }))} placeholder="Whole property" />}</Field>
          <Field label="Category" error={errors.category} required hint="Capital improvements are excluded from NOI.">{(p) => <Select {...p} value={v.category} onChange={set("category")} options={EXPENSE_CATEGORIES} />}</Field>
          <Field label="Vendor" error={errors.vendorId}>{(p) => <Select {...p} value={v.vendorId} onChange={set("vendorId")} options={vendors} placeholder="None" />}</Field>
          <Field label="Amount ($)" error={errors.amount} required>{(p) => <Input {...p} inputMode="decimal" value={v.amount} onChange={set("amount")} />}</Field>
          <Field label="Date" error={errors.incurredOn} required>{(p) => <Input {...p} type="date" value={v.incurredOn} onChange={set("incurredOn")} />}</Field>
          <Field label="Description" error={errors.description} required className="sm:col-span-2">{(p) => <Input {...p} value={v.description} onChange={set("description")} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}

export function ExpensesPanel({ propertyId }: { propertyId?: string }) {
  const toast = useToast();
  const list = useListState({ category: "", propertyId: propertyId ?? "", from: "", to: "" }, 25);
  const { data, meta, error, loading, reload } = useApi<ExpenseDto[]>("/expenses", list.query);
  const [editing, setEditing] = useState<ExpenseDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<ExpenseDto | null>(null);
  const { can } = useSession();
  const columns: Column<ExpenseDto>[] = [
    { key: "date", header: "Date", cell: (e) => formatDate(e.incurredOn) },
    { key: "description", header: "Description", cell: (e) => <div><p className="max-w-[320px] truncate text-slate-900">{e.description}</p>{e.vendor && <p className="text-xs text-slate-500">{e.vendor.name}</p>}</div> },
    ...(propertyId ? [] : [{ key: "property", header: "Property", cell: (e: ExpenseDto) => `${e.property.name}${e.unit ? ` · ${e.unit.unitNumber}` : ""}` }]),
    { key: "category", header: "Category", cell: (e) => <Badge tone={e.category === "CAPITAL_IMPROVEMENT" ? "violet" : "gray"}>{enumLabel(e.category)}</Badge> },
    { key: "amount", header: "Amount", align: "right", cell: (e) => <span className="tabular-nums">{formatMoney(e.amount, { cents: true })}</span> },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (e) =>
        can("finance:write") && (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>Edit</Button>
            <Button size="sm" variant="ghost" onClick={() => setDeleting(e)} aria-label="Delete expense"><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        ),
    },
  ];
  return (
    <>
      <Toolbar>
        <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search description" className="sm:max-w-xs sm:flex-1" />
        <FilterSelect label="Category" value={list.filters.category} onChange={(v) => list.setFilter("category", v)} options={EXPENSE_CATEGORIES} placeholder="All categories" />
        <input type="date" aria-label="From date" value={list.filters.from} onChange={(e) => list.setFilter("from", e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" />
        <input type="date" aria-label="To date" value={list.filters.to} onChange={(e) => list.setFilter("to", e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" />
        <div className="flex items-center gap-3 sm:ml-auto">
          {meta?.totalAmount !== undefined && <span className="text-xs text-slate-500">Total <strong className="tabular-nums text-slate-800">{formatMoney(String(meta.totalAmount), { cents: true })}</strong></span>}
          <Can permission="finance:write"><Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>Record expense</Button></Can>
        </div>
      </Toolbar>
      <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} rowKey={(e) => e.id} />
      <Pagination meta={meta} onPage={list.setPage} />
      {editing && <ExpenseFormModal expense={editing === "new" ? undefined : editing} propertyId={propertyId} onClose={() => setEditing(null)} onSaved={reload} />}
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete expense?" confirmLabel="Delete" onConfirm={async () => { await api.delete(`/expenses/${deleting!.id}`); toast.success("Expense deleted"); reload(); }}>
        “{deleting?.description}” ({formatMoney(deleting?.amount, { cents: true })}) will be removed. The deletion is recorded in the audit log.
      </ConfirmDialog>
    </>
  );
}
