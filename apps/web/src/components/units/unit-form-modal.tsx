"use client";

import { useState, type FormEvent } from "react";
import { UNIT_STATUSES, type UnitDto } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/hooks/use-api";
import { usePropertyOptions } from "@/hooks/use-options";
import { api } from "@/lib/api";

/** Create or edit a unit. Occupancy status is driven by leases, so only non-lease statuses are offered. */
export function UnitFormModal({
  open,
  onClose,
  onSaved,
  unit,
  propertyId,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (u: UnitDto) => void;
  unit?: UnitDto;
  propertyId?: string;
}) {
  const toast = useToast();
  const properties = usePropertyOptions();
  const [values, setValues] = useState(() => ({
    propertyId: unit?.propertyId ?? propertyId ?? "",
    unitNumber: unit?.unitNumber ?? "",
    bedrooms: String(unit?.bedrooms ?? 1),
    bathrooms: unit?.bathrooms ?? "1",
    squareFeet: unit?.squareFeet?.toString() ?? "",
    marketRent: unit?.marketRent ?? "",
    securityDeposit: unit?.securityDeposit ?? "",
    status: unit?.status ?? "VACANT",
    availableFrom: unit?.availableFrom ?? "",
    notes: unit?.notes ?? "",
  }));
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => {
    const { propertyId: pid, ...rest } = values;
    const body = { ...rest, securityDeposit: rest.securityDeposit || "0" };
    return unit ? api.patch<UnitDto>(`/units/${unit.id}`, body) : api.post<UnitDto>("/units", { ...body, propertyId: pid });
  });
  const errors = fieldErrors(error);
  const leased = Boolean(unit?.currentLease);
  const statusOptions = UNIT_STATUSES.filter((s) => (leased ? ["OCCUPIED", "NOTICE_GIVEN", "UNDER_MAINTENANCE"] : ["VACANT", "UNDER_MAINTENANCE", "OFF_MARKET"]).includes(s));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const saved = await run();
    if (saved) {
      toast.success(unit ? "Unit updated" : "Unit created");
      onSaved(saved);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={unit ? `Edit unit ${unit.unitNumber}` : "Add unit"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="unit-form" loading={pending}>{unit ? "Save" : "Create unit"}</Button>
        </>
      }
    >
      <form id="unit-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormGrid cols={3}>
          {!unit && !propertyId && (
            <Field label="Property" error={errors.propertyId} required className="sm:col-span-3">
              {(p) => <Select {...p} value={values.propertyId} onChange={set("propertyId")} options={properties} placeholder="Select a property" />}
            </Field>
          )}
          <Field label="Unit number" error={errors.unitNumber} required>
            {(p) => <Input {...p} value={values.unitNumber} onChange={set("unitNumber")} placeholder="e.g. 204" />}
          </Field>
          <Field label="Bedrooms" error={errors.bedrooms}>
            {(p) => <Input {...p} type="number" min={0} value={values.bedrooms} onChange={set("bedrooms")} />}
          </Field>
          <Field label="Bathrooms" error={errors.bathrooms}>
            {(p) => <Input {...p} type="number" min={0} step={0.5} value={values.bathrooms} onChange={set("bathrooms")} />}
          </Field>
          <Field label="Square feet" error={errors.squareFeet}>
            {(p) => <Input {...p} type="number" min={0} value={values.squareFeet} onChange={set("squareFeet")} />}
          </Field>
          <Field label="Monthly rent ($)" error={errors.marketRent} required>
            {(p) => <Input {...p} inputMode="decimal" value={values.marketRent} onChange={set("marketRent")} />}
          </Field>
          <Field label="Security deposit ($)" error={errors.securityDeposit}>
            {(p) => <Input {...p} inputMode="decimal" value={values.securityDeposit} onChange={set("securityDeposit")} />}
          </Field>
          <Field label="Availability" error={errors.status} hint={leased ? "Occupied through an active lease." : undefined}>
            {(p) => <Select {...p} value={values.status} onChange={set("status")} options={statusOptions} />}
          </Field>
          <Field label="Available from" error={errors.availableFrom}>
            {(p) => <Input {...p} type="date" value={values.availableFrom} onChange={set("availableFrom")} />}
          </Field>
          <Field label="Notes" error={errors.notes} className="sm:col-span-3">
            {(p) => <Textarea {...p} value={values.notes} onChange={set("notes")} rows={2} />}
          </Field>
        </FormGrid>
        {!Object.keys(errors).length && <FormError error={error} />}
      </form>
    </Modal>
  );
}
