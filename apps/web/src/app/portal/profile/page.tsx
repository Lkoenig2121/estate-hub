"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { TenantDto } from "@estatehub/types";
import { ProfileForms } from "@/components/settings/profile-forms";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, fieldErrors } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";

export default function PortalProfilePage() {
  const toast = useToast();
  const { data, reload } = useApi<TenantDto>("/portal/profile");
  const [v, setV] = useState({ phone: "", emergencyContactName: "", emergencyContactPhone: "" });
  useEffect(() => {
    if (data) setV({ phone: data.phone ?? "", emergencyContactName: data.emergencyContactName ?? "", emergencyContactPhone: data.emergencyContactPhone ?? "" });
  }, [data]);
  const save = useAction(() => api.patch("/portal/profile", v));
  const errors = fieldErrors(save.error);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Profile</h1>
      <ProfileForms showPhone={false} />
      <Card>
        <CardHeader title="Contact details" description="Shared with your property manager." />
        <CardBody>
          <form
            className="space-y-4"
            noValidate
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await save.run()) {
                toast.success("Contact details saved");
                reload();
              }
            }}
          >
            <FormGrid cols={3}>
              <Field label="Phone" error={errors.phone}>{(p) => <Input {...p} type="tel" value={v.phone} onChange={(e) => setV((s) => ({ ...s, phone: e.target.value }))} />}</Field>
              <Field label="Emergency contact" error={errors.emergencyContactName}>{(p) => <Input {...p} value={v.emergencyContactName} onChange={(e) => setV((s) => ({ ...s, emergencyContactName: e.target.value }))} />}</Field>
              <Field label="Emergency phone" error={errors.emergencyContactPhone}>{(p) => <Input {...p} type="tel" value={v.emergencyContactPhone} onChange={(e) => setV((s) => ({ ...s, emergencyContactPhone: e.target.value }))} />}</Field>
            </FormGrid>
            {!Object.keys(errors).length && <FormError error={save.error} />}
            <div className="flex justify-end"><Button type="submit" loading={save.pending}>Save contact details</Button></div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
