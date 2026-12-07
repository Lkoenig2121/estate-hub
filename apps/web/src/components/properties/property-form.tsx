"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MapPin, X } from "lucide-react";
import { PROPERTY_STATUSES, PROPERTY_TYPES, type PropertyDetail } from "@estatehub/types";
import { AddressAutocomplete, type SelectedPlace } from "@/components/maps/address-autocomplete";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea, fieldErrors } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/hooks/use-api";
import { api } from "@/lib/api";

type Values = Record<string, string>;

const fromProperty = (p?: PropertyDetail): Values => ({
  name: p?.name ?? "",
  type: p?.type ?? "MULTI_FAMILY",
  status: p && p.status !== "ARCHIVED" ? p.status : "ACTIVE",
  addressLine1: p?.addressLine1 ?? "",
  addressLine2: p?.addressLine2 ?? "",
  city: p?.city ?? "",
  state: p?.state ?? "",
  postalCode: p?.postalCode ?? "",
  country: p?.country ?? "US",
  description: p?.description ?? "",
  yearBuilt: p?.yearBuilt?.toString() ?? "",
  totalSqft: p?.totalSqft?.toString() ?? "",
  lotSizeSqft: p?.lotSizeSqft?.toString() ?? "",
  purchasePrice: p?.purchasePrice ?? "",
  purchaseDate: p?.purchaseDate?.slice(0, 10) ?? "",
  currentValue: p?.currentValue ?? "",
});

const GEOCODE_MESSAGES: Record<string, string> = {
  NOT_CONFIGURED: "Saved. Server-side geocoding is not configured, so place the pin on the Map tab.",
  NOT_FOUND: "Saved, but Google could not find that address. Place the pin on the Map tab.",
  FAILED: "Saved, but geocoding failed. Retry or place the pin on the Map tab.",
};

export function PropertyForm({ property }: { property?: PropertyDetail }) {
  const router = useRouter();
  const toast = useToast();
  const [values, setValues] = useState<Values>(() => fromProperty(property));
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; placeId: string | null; label: string } | null>(null);
  const set = (key: string) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const { run, pending, error } = useAction(async () => {
    const body = { ...values, ...(coords ? { latitude: coords.latitude, longitude: coords.longitude, placeId: coords.placeId } : {}) };
    return property
      ? api.patch<PropertyDetail & { geocoding: string }>(`/properties/${property.id}`, body)
      : api.post<PropertyDetail & { geocoding: string }>("/properties", body);
  });
  const errors = fieldErrors(error);

  const onPlace = (place: SelectedPlace) => {
    setValues((v) => ({ ...v, addressLine1: place.addressLine1 || v.addressLine1, city: place.city || v.city, state: place.state || v.state, postalCode: place.postalCode || v.postalCode, country: place.country || v.country }));
    setCoords({ latitude: place.latitude, longitude: place.longitude, placeId: place.placeId, label: place.formattedAddress });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const saved = await run();
    if (!saved) return;
    const msg = GEOCODE_MESSAGES[saved.geocoding];
    if (msg) toast.error(msg);
    else toast.success(property ? "Property updated" : "Property created");
    router.push(`/properties/${saved.id}${msg ? "?tab=map" : ""}`);
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Card>
        <CardHeader title="Basics" />
        <CardBody>
          <FormGrid cols={3}>
            <Field label="Property name" error={errors.name} required className="sm:col-span-3">
              {(p) => <Input {...p} value={values.name} onChange={set("name")} placeholder="e.g. Riverside Commons" />}
            </Field>
            <Field label="Property type" error={errors.type} required>
              {(p) => <Select {...p} value={values.type} onChange={set("type")} options={PROPERTY_TYPES} />}
            </Field>
            <Field label="Status" error={errors.status}>
              {(p) => <Select {...p} value={values.status} onChange={set("status")} options={PROPERTY_STATUSES.filter((s) => s !== "ARCHIVED")} />}
            </Field>
            <Field label="Year built" error={errors.yearBuilt}>
              {(p) => <Input {...p} type="number" inputMode="numeric" value={values.yearBuilt} onChange={set("yearBuilt")} />}
            </Field>
            <Field label="Description" error={errors.description} className="sm:col-span-3">
              {(p) => <Textarea {...p} value={values.description} onChange={set("description")} rows={3} />}
            </Field>
          </FormGrid>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Address & location" description="Coordinates are geocoded from the address when the property is saved." />
        <CardBody className="space-y-4">
          <AddressAutocomplete onSelect={onPlace} />
          {coords && (
            <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {coords.label} ({coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)})
              </span>
              <button type="button" onClick={() => setCoords(null)} aria-label="Clear selected place"><X className="h-3.5 w-3.5" /></button>
            </div>
          )}
          <FormGrid cols={3}>
            <Field label="Street address" error={errors.addressLine1} required className="sm:col-span-2">
              {(p) => <Input {...p} value={values.addressLine1} onChange={set("addressLine1")} autoComplete="address-line1" />}
            </Field>
            <Field label="Address line 2" error={errors.addressLine2}>
              {(p) => <Input {...p} value={values.addressLine2} onChange={set("addressLine2")} autoComplete="address-line2" />}
            </Field>
            <Field label="City" error={errors.city} required>
              {(p) => <Input {...p} value={values.city} onChange={set("city")} autoComplete="address-level2" />}
            </Field>
            <Field label="State" error={errors.state} required>
              {(p) => <Input {...p} value={values.state} onChange={set("state")} autoComplete="address-level1" />}
            </Field>
            <Field label="ZIP / postal code" error={errors.postalCode} required>
              {(p) => <Input {...p} value={values.postalCode} onChange={set("postalCode")} autoComplete="postal-code" />}
            </Field>
          </FormGrid>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Size & valuation" />
        <CardBody>
          <FormGrid cols={3}>
            <Field label="Building size (sq ft)" error={errors.totalSqft}>
              {(p) => <Input {...p} type="number" inputMode="numeric" value={values.totalSqft} onChange={set("totalSqft")} />}
            </Field>
            <Field label="Lot size (sq ft)" error={errors.lotSizeSqft}>
              {(p) => <Input {...p} type="number" inputMode="numeric" value={values.lotSizeSqft} onChange={set("lotSizeSqft")} />}
            </Field>
            <Field label="Purchase date" error={errors.purchaseDate}>
              {(p) => <Input {...p} type="date" value={values.purchaseDate} onChange={set("purchaseDate")} />}
            </Field>
            <Field label="Purchase price ($)" error={errors.purchasePrice}>
              {(p) => <Input {...p} inputMode="decimal" value={values.purchasePrice} onChange={set("purchasePrice")} />}
            </Field>
            <Field label="Current value ($)" error={errors.currentValue} hint="Used for portfolio value and cap rate.">
              {(p) => <Input {...p} inputMode="decimal" value={values.currentValue} onChange={set("currentValue")} />}
            </Field>
          </FormGrid>
        </CardBody>
      </Card>

      {!Object.keys(errors).length && <FormError error={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={pending}>{property ? "Save changes" : "Create property"}</Button>
      </div>
    </form>
  );
}
