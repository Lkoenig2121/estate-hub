"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { SessionInfo } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, fieldErrors } from "@/components/ui/form";
import { useAction } from "@/hooks/use-api";
import { api } from "@/lib/api";

const DEMO = [
  ["owner@estatehub.dev", "Owner"],
  ["manager@estatehub.dev", "Manager"],
  ["tenant@estatehub.dev", "Tenant"],
  ["admin@estatehub.dev", "Super admin"],
] as const;

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { run, pending, error } = useAction((body: { email: string; password: string }) => api.post<SessionInfo>("/auth/login", body));
  const errors = fieldErrors(error);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const session = await run({ email, password });
    if (!session) return;
    const next = params.get("next");
    const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
    // Full navigation so the new session cookie is used everywhere.
    window.location.href = session.role === "TENANT" ? "/portal/dashboard" : safeNext ?? "/dashboard";
  };

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-slate-500">Welcome back. Sign in to your EstateHub workspace.</p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <Field label="Email" error={errors.email} required>
          {(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
        </Field>
        <Field label="Password" error={errors.password} required>
          {(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
        </Field>
        {!errors.email && !errors.password && <FormError error={error} />}
        <Button type="submit" className="w-full" loading={pending}>Sign in</Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        New to EstateHub?{" "}
        <Link href="/register" className="font-medium text-brand-600 hover:text-brand-700">Create an organization</Link>
      </p>
      <div className="mt-10 rounded-lg border border-dashed border-slate-300 p-4">
        <p className="text-xs font-medium text-slate-600">Demo accounts (seed data) · password <code className="rounded bg-slate-100 px-1">EstateHub123!</code></p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {DEMO.map(([demoEmail, label]) => (
            <button
              key={demoEmail}
              type="button"
              onClick={() => { setEmail(demoEmail); setPassword("EstateHub123!"); }}
              className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:border-slate-300 hover:bg-slate-50"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
