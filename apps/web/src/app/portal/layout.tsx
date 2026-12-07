"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { FileText, Home, KeyRound, Receipt, UserRound, Wrench } from "lucide-react";
import { Logo, NotificationBell, UserMenu } from "@/components/layout/app-shell";
import { SessionProvider, useSession } from "@/components/providers/session-provider";
import { LoadingBlock } from "@/components/ui/states";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/portal/dashboard", label: "Home", icon: Home },
  { href: "/portal/payments", label: "Payments", icon: Receipt },
  { href: "/portal/lease", label: "My lease", icon: KeyRound },
  { href: "/portal/maintenance", label: "Maintenance", icon: Wrench },
  { href: "/portal/documents", label: "Documents", icon: FileText },
  { href: "/portal/profile", label: "Profile", icon: UserRound },
];

function PortalShell({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const isTenant = session.role === "TENANT";
  useEffect(() => {
    if (!isTenant) router.replace("/dashboard");
  }, [isTenant, router]);
  if (!isTenant) return <LoadingBlock label="Redirecting…" className="min-h-screen" />;

  return (
    <div className="min-h-screen">
      <header className="bg-navy-900">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/portal/dashboard"><Logo /></Link>
          <span className="hidden text-xs text-navy-300 sm:block">Tenant portal · {session.organization?.name}</span>
          <div className="ml-auto flex items-center gap-1 rounded-lg bg-white/95 px-1">
            <NotificationBell portal />
            <UserMenu profileHref="/portal/profile" />
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6" aria-label="Portal">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("flex shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2.5 text-sm font-medium", active ? "bg-slate-100 text-slate-900" : "text-navy-200 hover:text-white")}>
                <Icon className="h-4 w-4" /> {label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <PortalShell>{children}</PortalShell>
    </SessionProvider>
  );
}
