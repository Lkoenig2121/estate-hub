import type { ReactNode } from "react";
import { Building2, MapPinned, ShieldCheck, Wallet } from "lucide-react";
import { Logo } from "@/components/layout/app-shell";

const points = [
  { icon: Building2, text: "Properties, units, tenants and leases in one place" },
  { icon: MapPinned, text: "Satellite map explorer for your whole portfolio" },
  { icon: Wallet, text: "Rent tracking, expenses and NOI reporting" },
  { icon: ShieldCheck, text: "Role-based access with a tamper-proof audit trail" },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-900 p-10 lg:flex">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, white 1px, transparent 0)", backgroundSize: "22px 22px" }} aria-hidden />
        <div className="relative">
          <Logo />
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">Run your real estate portfolio with clarity.</h2>
          <ul className="mt-8 space-y-4">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-navy-100">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-800 text-emerald-400">
                  <Icon className="h-4 w-4" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-navy-400">© {new Date().getFullYear()} EstateHub</p>
      </div>
      <div className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo dark={false} />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
