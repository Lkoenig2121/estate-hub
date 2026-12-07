"use client";

import { Check, Minus } from "lucide-react";
import { PERMISSIONS, ROLES, ROLE_DESCRIPTIONS, ROLE_PERMISSIONS, enumLabel, type Permission } from "@estatehub/types";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";

const GROUPS: { label: string; prefix: string[] }[] = [
  { label: "Portfolio", prefix: ["dashboard", "property", "unit", "analytics"] },
  { label: "Leasing", prefix: ["tenant", "application", "lease"] },
  { label: "Finance", prefix: ["finance"] },
  { label: "Operations", prefix: ["maintenance", "vendor", "document"] },
  { label: "Administration", prefix: ["org", "member", "audit", "billing"] },
  { label: "Tenant portal", prefix: ["portal"] },
];

const PERMISSION_LABELS: Partial<Record<Permission, string>> = {
  "dashboard:view": "View dashboard",
  "property:boundary": "Draw property boundaries",
  "tenant:invite": "Invite tenants to portal",
  "application:review": "Review & decide applications",
  "finance:write": "Record payments, invoices & expenses",
  "vendor:write": "Manage vendors",
  "org:manage": "Edit organization settings",
  "member:read": "View members",
  "member:manage": "Invite & manage members",
  "audit:read": "View audit log",
  "billing:manage": "Manage billing",
  "portal:access": "Use tenant portal",
};

const label = (p: Permission) => PERMISSION_LABELS[p] ?? `${p.split(":")[1] === "read" ? "View" : p.split(":")[1] === "write" ? "Create & edit" : enumLabel(p.split(":")[1].toUpperCase())} ${p.split(":")[0]}s`;

export default function RolesPage() {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {ROLES.map((r) => (
          <Card key={r}>
            <CardBody>
              <p className="text-sm font-semibold text-slate-900">{enumLabel(r)}</p>
              <p className="mt-1 text-sm text-slate-500">{ROLE_DESCRIPTIONS[r]}</p>
            </CardBody>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader title="Permission matrix" description="Enforced by the API on every request; the interface only hides what a role cannot use." />
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5 text-left font-medium">Permission</th>
                {ROLES.map((r) => <th key={r} className="px-4 py-2.5 text-center font-medium">{enumLabel(r)}</th>)}
              </tr>
            </thead>
            {GROUPS.map((g) => (
              <tbody key={g.label} className="divide-y divide-slate-100">
                <tr><td colSpan={ROLES.length + 1} className="bg-white px-4 pb-1 pt-4 text-xs font-semibold text-slate-900">{g.label}</td></tr>
                {PERMISSIONS.filter((p) => g.prefix.includes(p.split(":")[0])).map((p) => (
                  <tr key={p}>
                    <td className="px-4 py-2 text-slate-600">{label(p)} <code className="ml-1 text-2xs text-slate-400">{p}</code></td>
                    {ROLES.map((r) => (
                      <td key={r} className="px-4 py-2 text-center">
                        {ROLE_PERMISSIONS[r].includes(p) ? <Check className="mx-auto h-4 w-4 text-emerald-600" aria-label="Allowed" /> : <Minus className="mx-auto h-4 w-4 text-slate-300" aria-label="Not allowed" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Card>
      <Notice>Property managers can additionally be limited to specific properties under Users &amp; access. Roles are fixed in this version; custom roles can be added on top of the same permission keys.</Notice>
    </>
  );
}
