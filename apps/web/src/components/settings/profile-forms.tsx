"use client";

import { useState, type FormEvent } from "react";
import { useSession } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, fieldErrors } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/hooks/use-api";
import { api } from "@/lib/api";

/** Name / phone and password change, used by staff settings and the tenant portal. */
export function ProfileForms({ showPhone = true }: { showPhone?: boolean }) {
  const { session, refresh } = useSession();
  const toast = useToast();
  const [profile, setProfile] = useState({ firstName: session.user.firstName, lastName: session.user.lastName, phone: session.user.phone ?? "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const saveProfile = useAction(() => api.patch("/auth/profile", showPhone ? profile : { firstName: profile.firstName, lastName: profile.lastName }));
  const savePw = useAction(() => api.post("/auth/change-password", pw));
  const pErr = fieldErrors(saveProfile.error);
  const pwErr = fieldErrors(savePw.error);

  return (
    <>
      <Card>
        <CardHeader title="Profile" description={session.user.email} />
        <CardBody>
          <form
            className="space-y-4"
            noValidate
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await saveProfile.run()) {
                toast.success("Profile saved");
                await refresh();
              }
            }}
          >
            <FormGrid cols={3}>
              <Field label="First name" error={pErr.firstName}>{(p) => <Input {...p} value={profile.firstName} onChange={(e) => setProfile((s) => ({ ...s, firstName: e.target.value }))} />}</Field>
              <Field label="Last name" error={pErr.lastName}>{(p) => <Input {...p} value={profile.lastName} onChange={(e) => setProfile((s) => ({ ...s, lastName: e.target.value }))} />}</Field>
              {showPhone && <Field label="Phone" error={pErr.phone}>{(p) => <Input {...p} type="tel" value={profile.phone} onChange={(e) => setProfile((s) => ({ ...s, phone: e.target.value }))} />}</Field>}
            </FormGrid>
            {!Object.keys(pErr).length && <FormError error={saveProfile.error} />}
            <div className="flex justify-end"><Button type="submit" loading={saveProfile.pending}>Save profile</Button></div>
          </form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Password" description="Changing your password signs you out on every other device." />
        <CardBody>
          <form
            className="space-y-4"
            noValidate
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await savePw.run()) {
                toast.success("Password changed");
                setPw({ currentPassword: "", newPassword: "" });
              }
            }}
          >
            <FormGrid>
              <Field label="Current password" error={pwErr.currentPassword}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw((s) => ({ ...s, currentPassword: e.target.value }))} />}</Field>
              <Field label="New password" error={pwErr.newPassword} hint="At least 10 characters with a letter and a number.">{(p) => <Input {...p} type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw((s) => ({ ...s, newPassword: e.target.value }))} />}</Field>
            </FormGrid>
            {!Object.keys(pwErr).length && <FormError error={savePw.error} />}
            <div className="flex justify-end"><Button type="submit" loading={savePw.pending}>Change password</Button></div>
          </form>
        </CardBody>
      </Card>
    </>
  );
}
