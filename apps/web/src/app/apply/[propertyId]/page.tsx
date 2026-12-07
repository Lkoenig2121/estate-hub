"use client";

import { use, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/layout/app-shell";
import { FilePicker, multipart } from "@/components/maintenance/maintenance-components";
import { PropertyThumb } from "@/components/properties/property-thumb";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { enumLabel, formatDate, formatMoney } from "@/lib/format";

interface Listing {
  id: string;
  name: string;
  type: string;
  city: string;
  state: string;
  organizationName: string;
  imageUrl: string | null;
  units: { id: string; unitNumber: string; bedrooms: number; bathrooms: string; squareFeet: number | null; marketRent: string; availableFrom: string | null }[];
}

/** Public, unauthenticated rental application form for a property. */
export default function ApplyPage({ params }: { params: Promise<{ propertyId: string }> }) {
  const { propertyId } = use(params);
  const listing = useApi<Listing>(`/public/properties/${propertyId}`);
  const [v, setV] = useState({ unitId: "", firstName: "", lastName: "", email: "", phone: "", dateOfBirth: "", currentAddress: "", employer: "", jobTitle: "", monthlyIncome: "", desiredMoveIn: "", occupants: "1", hasPets: false, petDetails: "", applicantNotes: "", refName: "", refPhone: "", consent: false });
  const [files, setFiles] = useState<File[]>([]);
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => {
    const { refName, refPhone, consent: _consent, ...rest } = v;
    return api.upload("/public/applications", multipart({ ...rest, propertyId, references: refName ? [{ name: refName, relationship: "Reference", phone: refPhone }] : undefined }, files));
  });
  const errors = fieldErrors(error);

  if (listing.loading) return <LoadingBlock className="min-h-screen" />;
  if (listing.error || !listing.data) return <ErrorState className="min-h-screen" error={listing.error ?? new Error("This property is not accepting applications.")} />;
  const l = listing.data;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run()) setDone(true);
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-navy-900"><div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4"><Logo /><span className="text-xs text-navy-300">Rental application</span></div></header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <Card className="overflow-hidden">
          <div className="flex flex-col sm:flex-row">
            <PropertyThumb src={l.imageUrl} alt={l.name} className="h-40 w-full sm:h-auto sm:w-56" />
            <CardBody>
              <p className="text-xs text-slate-500">{l.organizationName}</p>
              <h1 className="text-xl font-semibold">{l.name}</h1>
              <p className="text-sm text-slate-500">{enumLabel(l.type)} · {l.city}, {l.state}</p>
              <p className="mt-2 text-sm text-slate-600">{l.units.length ? `${l.units.length} unit${l.units.length > 1 ? "s" : ""} available` : "Join the waitlist – no units are currently available."}</p>
            </CardBody>
          </div>
        </Card>

        {done ? (
          <Card>
            <CardBody className="py-12 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <h2 className="mt-3 text-lg font-semibold">Application submitted</h2>
              <p className="mt-1 text-sm text-slate-500">{l.organizationName} will review your application and contact you at {v.email}.</p>
            </CardBody>
          </Card>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-6">
            <Card>
              <CardHeader title="Home" />
              <CardBody>
                <FormGrid>
                  <Field label="Unit" error={errors.unitId}>{(p) => <Select {...p} value={v.unitId} onChange={set("unitId")} options={l.units.map((u) => ({ value: u.id, label: `Unit ${u.unitNumber} · ${u.bedrooms ? `${u.bedrooms} bd / ` : ""}${u.bathrooms} ba · ${formatMoney(u.marketRent)}/mo${u.availableFrom ? ` · from ${formatDate(u.availableFrom)}` : ""}` }))} placeholder="Any available unit" />}</Field>
                  <Field label="Desired move-in" error={errors.desiredMoveIn}>{(p) => <Input {...p} type="date" value={v.desiredMoveIn} onChange={set("desiredMoveIn")} />}</Field>
                </FormGrid>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="About you" />
              <CardBody>
                <FormGrid>
                  <Field label="First name" error={errors.firstName} required>{(p) => <Input {...p} autoComplete="given-name" value={v.firstName} onChange={set("firstName")} />}</Field>
                  <Field label="Last name" error={errors.lastName} required>{(p) => <Input {...p} autoComplete="family-name" value={v.lastName} onChange={set("lastName")} />}</Field>
                  <Field label="Email" error={errors.email} required>{(p) => <Input {...p} type="email" autoComplete="email" value={v.email} onChange={set("email")} />}</Field>
                  <Field label="Phone" error={errors.phone}>{(p) => <Input {...p} type="tel" autoComplete="tel" value={v.phone} onChange={set("phone")} />}</Field>
                  <Field label="Date of birth" error={errors.dateOfBirth}>{(p) => <Input {...p} type="date" value={v.dateOfBirth} onChange={set("dateOfBirth")} />}</Field>
                  <Field label="Number of occupants" error={errors.occupants}>{(p) => <Input {...p} type="number" min={1} max={20} value={v.occupants} onChange={set("occupants")} />}</Field>
                  <Field label="Current address" error={errors.currentAddress} className="sm:col-span-2">{(p) => <Input {...p} autoComplete="street-address" value={v.currentAddress} onChange={set("currentAddress")} />}</Field>
                </FormGrid>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Employment & income" />
              <CardBody>
                <FormGrid cols={3}>
                  <Field label="Employer" error={errors.employer}>{(p) => <Input {...p} value={v.employer} onChange={set("employer")} />}</Field>
                  <Field label="Job title" error={errors.jobTitle}>{(p) => <Input {...p} value={v.jobTitle} onChange={set("jobTitle")} />}</Field>
                  <Field label="Monthly income ($)" error={errors.monthlyIncome}>{(p) => <Input {...p} inputMode="decimal" value={v.monthlyIncome} onChange={set("monthlyIncome")} />}</Field>
                  <Field label="Reference name" className="sm:col-span-2">{(p) => <Input {...p} value={v.refName} onChange={set("refName")} placeholder="Previous landlord or employer" />}</Field>
                  <Field label="Reference phone">{(p) => <Input {...p} type="tel" value={v.refPhone} onChange={set("refPhone")} />}</Field>
                </FormGrid>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Additional information" />
              <CardBody className="space-y-4">
                <Checkbox label="I have pets" checked={v.hasPets} onChange={(e) => setV((s) => ({ ...s, hasPets: e.target.checked }))} />
                {v.hasPets && <Field label="Pet details" error={errors.petDetails}>{(p) => <Input {...p} value={v.petDetails} onChange={set("petDetails")} />}</Field>}
                <Field label="Anything else we should know?" error={errors.applicantNotes}>{(p) => <Textarea {...p} value={v.applicantNotes} onChange={set("applicantNotes")} />}</Field>
                <FilePicker files={files} onChange={setFiles} accept="application/pdf,image/jpeg,image/png" label="Supporting documents (pay stubs, ID)" />
                <Checkbox label="I confirm the information is accurate" description="The property manager may verify the details you provide. No background or credit check is run without your separate authorization." checked={v.consent} onChange={(e) => setV((s) => ({ ...s, consent: e.target.checked }))} />
              </CardBody>
            </Card>
            {!Object.keys(errors).length && <FormError error={error} />}
            {Object.keys(errors).length > 0 && <FormError error={new Error("Please correct the highlighted fields.")} />}
            <div className="flex justify-end"><Button type="submit" loading={pending} disabled={!v.consent}>Submit application</Button></div>
          </form>
        )}
      </main>
    </div>
  );
}
