"use client";

import { cn } from "@/lib/cn";
import type { MapTypeId } from "@/lib/google-maps";

const TYPES: { id: MapTypeId; label: string }[] = [
  { id: "roadmap", label: "Map" },
  { id: "satellite", label: "Satellite" },
  { id: "hybrid", label: "Hybrid" },
  { id: "terrain", label: "Terrain" },
];

/** Segmented control for the four Google base map types. */
export function MapTypeControl({ value, onChange, className }: { value: MapTypeId; onChange: (t: MapTypeId) => void; className?: string }) {
  return (
    <div className={cn("inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-pop", className)} role="radiogroup" aria-label="Map type">
      {TYPES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", value === t.id ? "bg-navy-900 text-white" : "text-slate-600 hover:bg-slate-100")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
