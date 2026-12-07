"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import type { SessionInfo } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { Field, FormError, FormGrid, Input, fieldErrors, formValues } from "@/components/ui/form";
import { useAction } from "@/hooks/use-api";
import { api } from "@/lib/api";

export default function RegisterPage() {
  const { run, pending, error } = useAction((body: Record<string, string>) => api.post<SessionInfo>("/auth/register", body));
  const errors = fieldErrors(error);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const session = await run(formValues(e.currentTarget));
    if (session) window.location.href = "/dashboard";
  };

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Create your organization</h1>
      <p className="mt-1 text-sm text-slate-500">You&apos;ll be the owner. Invite managers and tenants afterwards.</p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <Field label="Organization name" error={errors.organizationName} required>
          {(p) => <Input {...p} name="organizationName" placeholder="Acme Property Management" required />}
        </Field>
        <FormGrid>
          <Field label="First name" error={errors.firstName} required>
            {(p) => <Input {...p} name="firstName" autoComplete="given-name" required />}
          </Field>
          <Field label="Last name" error={errors.lastName} required>
            {(p) => <Input {...p} name="lastName" autoComplete="family-name" required />}
          </Field>
        </FormGrid>
        <Field label="Work email" error={errors.email} required>
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 10 characters, with a letter and a number." required>
          {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required />}
        </Field>
        {!Object.keys(errors).length && <FormError error={error} />}
        <Button type="submit" className="w-full" loading={pending}>Create organization</Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account? <Link href="/login" className="font-medium text-brand-600 hover:text-brand-700">Sign in</Link>
      </p>
    </>
  );
}
