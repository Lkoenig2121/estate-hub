"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Crosshair, List, MapPinOff, X } from "lucide-react";
import { PROPERTY_STATUSES, PROPERTY_TYPES, type MapPropertiesResponse, type PropertyType } from "@estatehub/types";
import { PropertyExplorerMap, TYPE_COLORS, type ExplorerMapHandle } from "@/components/maps/property-explorer-map";
import { Button } from "@/components/ui/button";
import { FilterSelect, SearchInput } from "@/components/ui/misc";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/cn";
import { enumLabel, formatMoney, formatPercent } from "@/lib/format";

export default function PropertyMapPage() {
  const mapRef = useRef<ExplorerMapHandle>(null);
  const [search, setSearch] = useState("");
  const [types, setTypes] = useState<PropertyType[]>([]);
  const [status, setStatus] = useState("");
  const [minOcc, setMinOcc] = useState("");
  const [bbox, setBbox] = useState<string | null>(null);
  const [viewportMoved, setViewportMoved] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const debounced = useDebounce(search);

  const query = { search: debounced, type: types, status, minOccupancy: minOcc, bbox: bbox ?? undefined };
  const { data, error, loading, reload } = useApi<MapPropertiesResponse>("/properties/map", query);
  // Re-fit the map when filters change, but not for "search this area".
  const fitKey = useMemo(() => JSON.stringify({ debounced, types, status, minOcc }), [debounced, types, status, minOcc]);

  const toggleType = (t: PropertyType) => {
    setBbox(null);
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const select = (id: string) => {
    setSelectedId(id);
    mapRef.current?.focus(id);
  };

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100vh-3.5rem)] sm:-mx-6 lg:-mx-8">
      <aside className={cn("flex w-full max-w-sm shrink-0 flex-col border-r border-slate-200 bg-white", panelOpen ? "flex" : "hidden", "absolute inset-y-14 left-0 z-10 sm:static sm:inset-auto")}>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-base font-semibold">Property explorer</h1>
            <button type="button" onClick={() => setPanelOpen(false)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 sm:hidden" aria-label="Hide list">
              <X className="h-4 w-4" />
            </button>
          </div>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setBbox(null); }} placeholder="Search name, address or city" />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Property types">
            {PROPERTY_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={types.includes(t)}
                onClick={() => toggleType(t)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  types.includes(t) ? "border-navy-900 bg-navy-900 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300",
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLORS[t] }} />
                {enumLabel(t)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setBbox(null); }} options={PROPERTY_STATUSES.filter((s) => s !== "ARCHIVED")} placeholder="Any status" />
            <FilterSelect
              label="Minimum occupancy"
              value={minOcc}
              onChange={(v) => { setMinOcc(v); setBbox(null); }}
              options={[{ value: "50", label: "≥ 50% occupied" }, { value: "80", label: "≥ 80% occupied" }, { value: "100", label: "Fully occupied" }]}
              placeholder="Any occupancy"
            />
          </div>
          {bbox && (
            <div className="flex items-center justify-between rounded-lg bg-brand-50 px-3 py-1.5 text-xs text-brand-800">
              Showing properties in the current map area
              <button type="button" onClick={() => setBbox(null)} className="font-medium underline">Clear</button>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between px-4 py-2 text-xs text-slate-500">
          <span>{data ? `${data.properties.length} on map` : "Loading…"}</span>
          {loading && <Spinner className="h-3.5 w-3.5" />}
        </div>
        <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
          {error && <ErrorState error={error} onRetry={reload} />}
          {data?.properties.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => select(p.id)} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50", selectedId === p.id && "bg-brand-50/60")}>
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TYPE_COLORS[p.type] }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{p.name}</span>
                  <span className="block truncate text-xs text-slate-500">{p.address}</span>
                  <span className="mt-1 flex gap-3 text-2xs text-slate-500">
                    <span>{p.unitCount} {p.unitCount === 1 ? "unit" : "units"}</span>
                    <span>{formatPercent(p.occupancyRate, 0)} occupied</span>
                    <span className="text-emerald-600">{formatMoney(p.monthlyIncome)}/mo</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
          {data && !data.properties.length && <li className="px-4 py-10 text-center text-sm text-slate-500">No mapped properties match these filters.</li>}
        </ul>
        {data && data.missingCoordinates.length > 0 && (
          <div className="border-t border-amber-200 bg-amber-50/70 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
              <MapPinOff className="h-3.5 w-3.5" /> {data.missingCoordinates.length} without coordinates
            </p>
            <ul className="mt-1.5 space-y-1">
              {data.missingCoordinates.slice(0, 5).map((m) => (
                <li key={m.id} className="text-xs">
                  <Link href={`/properties/${m.id}?tab=map`} className="text-amber-900 underline-offset-2 hover:underline">{m.name}</Link>
                  <span className="text-amber-700"> · set location</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
      <div className="relative flex-1">
        <PropertyExplorerMap
          ref={mapRef}
          properties={data?.properties ?? []}
          selectedId={selectedId}
          onSelect={setSelectedId}
          fitKey={fitKey}
          onViewportChange={() => setViewportMoved(true)}
        />
        <div className="absolute right-16 top-3 z-[5] flex gap-2">
          {!panelOpen && (
            <Button variant="secondary" size="sm" icon={<List className="h-3.5 w-3.5" />} onClick={() => setPanelOpen(true)}>List</Button>
          )}
          {viewportMoved && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Crosshair className="h-3.5 w-3.5" />}
              onClick={() => {
                const b = mapRef.current?.getBbox();
                if (b) setBbox(b);
                setViewportMoved(false);
              }}
            >
              Search this area
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
