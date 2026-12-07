"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, Building, Check, ChevronsUpDown, LogOut, Menu, ShieldCheck, UserRound, X } from "lucide-react";
import type { NotificationDto } from "@estatehub/types";
import { useSession } from "@/components/providers/session-provider";
import { Avatar } from "@/components/ui/misc";
import { useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { enumLabel, timeAgo } from "@/lib/format";
import { NAV_SECTIONS, isActive } from "./navigation";

function useClickOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onOutside]);
  return ref;
}

export function Logo({ dark = true }: { dark?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill={dark ? "#1c2a47" : "#121d35"} />
        <path d="M8 15.5 16 9l8 6.5V24a1 1 0 0 1-1 1h-4.5v-5.5h-5V25H9a1 1 0 0 1-1-1z" fill="#34d399" />
      </svg>
      <span className={cn("text-[15px] font-semibold tracking-tight", dark ? "text-white" : "text-slate-900")}>EstateHub</span>
    </span>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { can, session } = useSession();
  return (
    <div className="flex h-full flex-col bg-navy-900">
      <div className="flex h-14 items-center px-4">
        <Link href="/dashboard" onClick={onNavigate}>
          <Logo />
        </Link>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Main">
        {NAV_SECTIONS.map((section) => {
          const items = section.items.filter((i) => can(i.permission));
          if (!items.length) return null;
          return (
            <div key={section.title}>
              <p className="mb-1.5 px-2 text-2xs font-semibold uppercase tracking-wider text-navy-400">{section.title}</p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = isActive(pathname, item);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors",
                          active ? "bg-navy-700/70 text-white" : "text-navy-200 hover:bg-navy-800 hover:text-white",
                        )}
                      >
                        <Icon className={cn("h-4 w-4", active ? "text-emerald-400" : "text-navy-400")} aria-hidden />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-navy-800 px-4 py-3 text-2xs text-navy-400">
        {session.organization?.name}
        <span className="block text-navy-500">{session.role ? enumLabel(session.role) : ""}</span>
      </div>
    </div>
  );
}

function OrgSwitcher() {
  const { session, switchOrganization } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));
  const { data: allOrgs } = useApi<{ id: string; name: string }[]>(open && session.user.isSuperAdmin ? "/platform/organizations" : null);
  const options = session.user.isSuperAdmin && allOrgs
    ? allOrgs.map((o) => ({ id: o.id, name: o.name }))
    : session.memberships.map((m) => ({ id: m.organizationId, name: m.organizationName }));
  const canSwitch = session.memberships.length > 1 || session.user.isSuperAdmin;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => canSwitch && setOpen((o) => !o)}
        className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm", canSwitch && "hover:bg-slate-100")}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Building className="h-4 w-4 text-slate-400" aria-hidden />
        <span className="max-w-[200px] truncate font-medium text-slate-700">{session.organization?.name ?? "No organization"}</span>
        {canSwitch && <ChevronsUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden />}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-1 shadow-pop animate-fade-in" role="listbox">
          {session.user.isSuperAdmin && (
            <p className="flex items-center gap-1.5 px-2.5 py-1.5 text-2xs font-semibold uppercase tracking-wide text-slate-400">
              <ShieldCheck className="h-3 w-3" /> Super admin – all organizations
            </p>
          )}
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={o.id === session.organization?.id}
              onClick={() => void switchOrganization(o.id)}
              className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-slate-50"
            >
              <span className="truncate">{o.name}</span>
              {o.id === session.organization?.id && <Check className="h-4 w-4 text-emerald-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function NotificationBell({ portal = false }: { portal?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));
  const { data, reload } = useApi<{ items: NotificationDto[]; unread: number }>("/notifications");

  useEffect(() => {
    const t = setInterval(reload, 60_000);
    return () => clearInterval(t);
  }, [reload]);

  const markAll = async () => {
    await api.post("/notifications/read-all");
    reload();
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700" aria-label={`Notifications${data?.unread ? ` (${data.unread} unread)` : ""}`}>
        <Bell className="h-[18px] w-[18px]" />
        {Boolean(data?.unread) && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1 w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-pop animate-fade-in">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {Boolean(data?.unread) && (
              <button type="button" onClick={markAll} className="text-xs font-medium text-brand-600 hover:text-brand-700">Mark all read</button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {data?.items.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">You&apos;re all caught up.</li>}
            {data?.items.map((n) => {
              const href = n.link && (portal ? n.link.startsWith("/portal") : !n.link.startsWith("/portal")) ? n.link : null;
              const content = (
                <div className="flex gap-3 px-4 py-3 hover:bg-slate-50">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand-500")} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</p>}
                    <p className="mt-1 text-2xs text-slate-400">{timeAgo(n.createdAt)}</p>
                  </div>
                </div>
              );
              const markRead = () => !n.readAt && void api.post(`/notifications/${n.id}/read`).then(reload);
              return (
                <li key={n.id}>
                  {href ? (
                    <Link href={href} onClick={() => { markRead(); setOpen(false); }}>{content}</Link>
                  ) : (
                    <button type="button" className="w-full text-left" onClick={markRead}>{content}</button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function UserMenu({ profileHref }: { profileHref: string }) {
  const { session, logout } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));
  const name = `${session.user.firstName} ${session.user.lastName}`;
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100" aria-label="Account menu" aria-expanded={open}>
        <Avatar name={name} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-pop animate-fade-in">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-slate-500">{session.user.email}</p>
          </div>
          <div className="my-1 border-t border-slate-100" />
          <Link href={profileHref} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
            <UserRound className="h-4 w-4 text-slate-400" /> Profile & security
          </Link>
          <button type="button" onClick={() => void logout()} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
            <LogOut className="h-4 w-4 text-slate-400" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">
        <Sidebar />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setMobileOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-64 animate-slide-up">
            <button type="button" onClick={() => setMobileOpen(false)} className="absolute right-2 top-3 z-10 rounded-md p-1.5 text-navy-300 hover:bg-navy-800" aria-label="Close menu">
              <X className="h-4 w-4" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <OrgSwitcher />
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <UserMenu profileHref="/settings" />
          </div>
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
