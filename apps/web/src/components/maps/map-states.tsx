import { KeyRound, MapPinOff, TriangleAlert } from "lucide-react";
import { Spinner } from "@/components/ui/states";
import type { MapsStatus } from "@/lib/google-maps";

/** Loading / missing key / error overlays shared by every map. */
export function MapStatusOverlay({ status, error }: { status: MapsStatus; error: string | null }) {
  if (status === "ready") return null;
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50 p-6">
      {status === "loading" && (
        <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading Google Maps…
        </div>
      )}
      {status === "missing-key" && (
        <div className="max-w-md text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <KeyRound className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900">Google Maps is not configured</p>
          <p className="mt-1 text-sm text-slate-500">
            Add a browser key as <code className="rounded bg-slate-200 px-1 text-xs">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> in the root{" "}
            <code className="rounded bg-slate-200 px-1 text-xs">.env</code> and restart <code className="rounded bg-slate-200 px-1 text-xs">pnpm dev</code>.
          </p>
          <p className="mt-2 text-xs text-slate-400">Enable the Maps JavaScript, Places and Geocoding APIs for the key. Property data still works without maps.</p>
        </div>
      )}
      {status === "error" && (
        <div className="max-w-md text-center" role="alert">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
            <TriangleAlert className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900">Google Maps could not be loaded</p>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
        </div>
      )}
    </div>
  );
}

export function MissingCoordinates({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600">
        <MapPinOff className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-slate-900">No coordinates for this property</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">
        The address has not been geocoded yet. Re-run geocoding or place the pin on the map manually.
      </p>
      {children && <div className="mt-4 flex gap-2">{children}</div>}
    </div>
  );
}
