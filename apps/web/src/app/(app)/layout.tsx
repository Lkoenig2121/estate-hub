"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { SessionProvider, useSession } from "@/components/providers/session-provider";
import { EmptyState, LoadingBlock } from "@/components/ui/states";
import { Building2 } from "lucide-react";

function StaffGate({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const router = useRouter();
  const isTenant = session.role === "TENANT";
  useEffect(() => {
    if (isTenant) router.replace("/portal/dashboard");
  }, [isTenant, router]);

  if (isTenant) return <LoadingBlock label="Opening your tenant portal…" className="min-h-screen" />;
  if (!session.organization) {
    return (
      <EmptyState
        className="min-h-screen"
        icon={<Building2 className="h-5 w-5" />}
        title="You are not part of an organization"
        description="Ask an owner to invite you, or register a new organization."
      />
    );
  }
  return <AppShell>{children}</AppShell>;
}

export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <StaffGate>{children}</StaffGate>
    </SessionProvider>
  );
}
