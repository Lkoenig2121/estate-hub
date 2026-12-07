"use client";

import { useState, type FormEvent } from "react";
import type { ApplicationDto } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/hooks/use-api";
import { usePropertyOptions, useUnitOptions } from "@/hooks/use-options";
import { api } from "@/lib/api";

/** Staff entry of a rental application (e.g. a paper application). Applicants use /apply/[propertyId]. */
export function ApplicationFormModal({ onClose, onSaved, application }: { onClose: () => void; onSaved: (a: ApplicationDto) => void; application?: ApplicationDto }) {
  const toast = useToast();
  const properties = usePropertyOptions();
  const [v, setV] = useState({
    propertyId: application?.property.id ?? "",
    unitId: application?.unit?.id ?? "",
    firstName: application?.firstName ?? "",
    lastName: application?.lastName ?? "",
    email: application?.email ?? "",
    phone: application?.phone ?? "",
    dateOfBirth: application?.dateOfBirth ?? "",
    currentAddress: application?.currentAddress ?? "",
    employer: application?.employer ?? "",
    jobTitle: application?.jobTitle ?? "",
    monthlyIncome: application?.monthlyIncome ?? "",
    desiredMoveIn: application?.desiredMoveIn ?? "",
    occupants: String(application?.occupants ?? 1),
    hasPets: application?.hasPets ?? false,
    petDetails: application?.petDetails ?? "",
    applicantNotes: application?.applicantNotes ?? "",
  });
  const units = useUnitOptions(v.propertyId, { vacantOnly: true });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction((submit: boolean) =>
    application ? api.patch<ApplicationDto>(`/applications/${application.id}`, v) : api.post<ApplicationDto>("/applications", { ...v, submit }),
  );
  const errors = fieldErrors(error);

  const save = async (submit: boolean) => {
    const saved = await run(submit);
    if (saved) {
      toast.success(application ? "Application updated" : submit ? "Application submitted" : "Draft saved");
      onSaved(saved);
      onClose();
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save(true);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={application ? "Edit application" : "New rental application"}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          {!application && <Button variant="secondary" onClick={() => save(false)} loading={pending}>Save draft</Button>}
          <Button type="submit" form="app-form" loading={pending}>{application ? "Save" : "Submit application"}</Button>
        </>
      }
    >
      <form id="app-form" onSubmit={onSubmit} className="space-y-5" noValidate>
        <FormGrid cols={3}>
          <Field label="Property" error={errors.propertyId} required>{(p) => <Select {...p} value={v.propertyId} onChange={(e) => setV((s) => ({ ...s, propertyId: e.target.value, unitId: "" }))} options={properties} placeholder="Select property" />}</Field>
          <Field label="Unit" error={errors.unitId}>{(p) => <Select {...p} value={v.unitId} onChange={set("unitId")} options={units.map(({ value, label }) => ({ value, label }))} placeholder="Any available unit" />}</Field>
          <Field label="Desired move-in" error={errors.desiredMoveIn}>{(p) => <Input {...p} type="date" value={v.desiredMoveIn} onChange={set("desiredMoveIn")} />}</Field>
          <Field label="First name" error={errors.firstName} required>{(p) => <Input {...p} value={v.firstName} onChange={set("firstName")} />}</Field>
          <Field label="Last name" error={errors.lastName} required>{(p) => <Input {...p} value={v.lastName} onChange={set("lastName")} />}</Field>
          <Field label="Date of birth" error={errors.dateOfBirth}>{(p) => <Input {...p} type="date" value={v.dateOfBirth} onChange={set("dateOfBirth")} />}</Field>
          <Field label="Email" error={errors.email} required>{(p) => <Input {...p} type="email" value={v.email} onChange={set("email")} />}</Field>
          <Field label="Phone" error={errors.phone}>{(p) => <Input {...p} type="tel" value={v.phone} onChange={set("phone")} />}</Field>
          <Field label="Occupants" error={errors.occupants}>{(p) => <Input {...p} type="number" min={1} max={20} value={v.occupants} onChange={set("occupants")} />}</Field>
          <Field label="Current address" error={errors.currentAddress} className="sm:col-span-3">{(p) => <Input {...p} value={v.currentAddress} onChange={set("currentAddress")} />}</Field>
          <Field label="Employer" error={errors.employer}>{(p) => <Input {...p} value={v.employer} onChange={set("employer")} />}</Field>
          <Field label="Job title" error={errors.jobTitle}>{(p) => <Input {...p} value={v.jobTitle} onChange={set("jobTitle")} />}</Field>
          <Field label="Monthly income ($)" error={errors.monthlyIncome}>{(p) => <Input {...p} inputMode="decimal" value={v.monthlyIncome} onChange={set("monthlyIncome")} />}</Field>
          <div className="sm:col-span-3"><Checkbox label="Has pets" checked={v.hasPets} onChange={(e) => setV((s) => ({ ...s, hasPets: e.target.checked }))} /></div>
          {v.hasPets && <Field label="Pet details" error={errors.petDetails} className="sm:col-span-3">{(p) => <Input {...p} value={v.petDetails} onChange={set("petDetails")} />}</Field>}
          <Field label="Notes from applicant" error={errors.applicantNotes} className="sm:col-span-3">{(p) => <Textarea {...p} value={v.applicantNotes} onChange={set("applicantNotes")} rows={2} />}</Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}
