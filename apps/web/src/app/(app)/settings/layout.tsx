"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Permission } from "@estatehub/types";
import { useSession } from "@/components/providers/session-provider";
import { PageHeader } from "@/components/ui/misc";
import { cn } from "@/lib/cn";

const LINKS: { href: string; label: string; permission?: Permission }[] = [
  { href: "/settings", label: "Profile & security" },
  { href: "/settings/organization", label: "Organization", permission: "member:read" },
  { href: "/settings/users", label: "Users & access", permission: "member:read" },
  { href: "/settings/roles", label: "Roles & permissions", permission: "member:read" },
  { href: "/settings/audit-logs", label: "Audit log", permission: "audit:read" },
];

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { can } = useSession();
  return (
    <>
      <PageHeader title="Settings" description="Your account, organization, users, permissions and audit trail." />
      <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Settings">
          {LINKS.filter((l) => !l.permission || can(l.permission)).map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname === l.href ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium", pathname === l.href ? "bg-white text-slate-900 shadow-card ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900")}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 space-y-6">{children}</div>
      </div>
    </>
  );
}
