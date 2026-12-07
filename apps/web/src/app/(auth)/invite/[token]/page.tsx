"use client";

import { use, type FormEvent } from "react";
import Link from "next/link";
import type { InvitationPreview, SessionInfo } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { Field, FormError, FormGrid, Input, fieldErrors, formValues } from "@/components/ui/form";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { enumLabel } from "@/lib/format";

export default function AcceptInvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const preview = useApi<InvitationPreview>(`/auth/invitations/${token}`);
  const { run, pending, error } = useAction((body: Record<string, string>) => api.post<SessionInfo>("/auth/invitations/accept", body));
  const errors = fieldErrors(error);

  if (preview.loading) return <LoadingBlock />;
  if (preview.error || !preview.data) {
    return (
      <div>
        <ErrorState error={preview.error ?? new Error("Invitation not found")} />
        <p className="text-center text-sm"><Link href="/login" className="text-brand-600">Go to sign in</Link></p>
      </div>
    );
  }
  const inv = preview.data;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const session = await run({ ...formValues(e.currentTarget), token });
    if (session) window.location.href = session.role === "TENANT" ? "/portal/dashboard" : "/dashboard";
  };

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Join {inv.organizationName}</h1>
      <p className="mt-1 text-sm text-slate-500">
        You&apos;ve been invited as <strong>{enumLabel(inv.role)}</strong> ({inv.email}).
        {inv.userExists ? " Enter your existing password to accept." : " Create your account to accept."}
      </p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        {!inv.userExists && (
          <FormGrid>
            <Field label="First name" error={errors.firstName} required>
              {(p) => <Input {...p} name="firstName" autoComplete="given-name" required />}
            </Field>
            <Field label="Last name" error={errors.lastName} required>
              {(p) => <Input {...p} name="lastName" autoComplete="family-name" required />}
            </Field>
          </FormGrid>
        )}
        <Field label={inv.userExists ? "Your password" : "Choose a password"} error={errors.password} hint={inv.userExists ? undefined : "At least 10 characters, with a letter and a number."} required>
          {(p) => <Input {...p} name="password" type="password" autoComplete={inv.userExists ? "current-password" : "new-password"} required />}
        </Field>
        {!Object.keys(errors).length && <FormError error={error} />}
        <Button type="submit" className="w-full" loading={pending}>Accept invitation</Button>
      </form>
    </>
  );
}
