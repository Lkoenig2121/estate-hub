import {
  BarChart3,
  Building2,
  ClipboardList,
  DoorOpen,
  FileSignature,
  FileText,
  Hammer,
  LayoutDashboard,
  Map,
  Receipt,
  Settings,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@estatehub/types";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permission: Permission;
  /** Extra path prefixes that should highlight this item. */
  match?: string[];
  exact?: boolean;
}

export const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard:view" },
      { label: "Analytics", href: "/analytics", icon: BarChart3, permission: "analytics:read" },
    ],
  },
  {
    title: "Portfolio",
    items: [
      { label: "Properties", href: "/properties", icon: Building2, permission: "property:read", exact: true, match: ["/properties/new"] },
      { label: "Map Explorer", href: "/properties/map", icon: Map, permission: "property:read" },
      { label: "Units", href: "/units", icon: DoorOpen, permission: "unit:read" },
    ],
  },
  {
    title: "Leasing",
    items: [
      { label: "Tenants", href: "/tenants", icon: Users, permission: "tenant:read" },
      { label: "Applications", href: "/applications", icon: ClipboardList, permission: "application:read" },
      { label: "Leases", href: "/leases", icon: FileSignature, permission: "lease:read" },
    ],
  },
  {
    title: "Finance",
    items: [
      { label: "Financials", href: "/financials", icon: Wallet, permission: "finance:read", exact: true },
      { label: "Rent & Payments", href: "/financials/payments", icon: Receipt, permission: "finance:read" },
      { label: "Expenses", href: "/financials/expenses", icon: Receipt, permission: "finance:read" },
      { label: "Reports", href: "/financials/reports", icon: BarChart3, permission: "finance:read" },
    ],
  },
  {
    title: "Operations",
    items: [
      { label: "Maintenance", href: "/maintenance", icon: Wrench, permission: "maintenance:read", exact: true },
      { label: "Work Orders", href: "/maintenance/work-orders", icon: Hammer, permission: "maintenance:read" },
      { label: "Documents", href: "/documents", icon: FileText, permission: "document:read" },
    ],
  },
  {
    title: "Administration",
    items: [{ label: "Settings", href: "/settings", icon: Settings, permission: "member:read" }],
  },
];

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    if (pathname === item.href) return true;
    // detail pages like /properties/abc, but not sibling sections like /properties/map
    const siblings = NAV_SECTIONS.flatMap((s) => s.items).filter((i) => i !== item && i.href.startsWith(item.href + "/"));
    if (pathname.startsWith(item.href + "/") && !siblings.some((s) => pathname.startsWith(s.href))) return true;
    return Boolean(item.match?.some((m) => pathname.startsWith(m)));
  }
  return pathname === item.href || pathname.startsWith(item.href + "/");
}
