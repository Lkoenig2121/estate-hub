"use client";

import Link from "next/link";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import { ArrowRight, Building2, PersonStanding } from "lucide-react";
import type { MapProperty, PropertyType } from "@estatehub/types";
import { StatusBadge } from "@/components/ui/badge";
import { assetUrl } from "@/lib/api";
import { enumLabel, formatMoney, formatPercent } from "@/lib/format";
import { MAP_ID, useGoogleMaps, type MapTypeId } from "@/lib/google-maps";
import { MapStatusOverlay } from "./map-states";
import { MapTypeControl } from "./map-type-control";

export const TYPE_COLORS: Record<PropertyType, string> = {
  SINGLE_FAMILY: "#10b981",
  MULTI_FAMILY: "#3468f5",
  COMMERCIAL: "#f59e0b",
  INDUSTRIAL: "#64748b",
  MIXED_USE: "#8b5cf6",
};

const DEFAULT_CENTER = { lat: 39.5, lng: -98.35 }; // continental US

export interface ExplorerMapHandle {
  /** Current viewport as "south,west,north,east" for the API's PostGIS bbox filter. */
  getBbox: () => string | null;
  focus: (id: string) => void;
}

interface Props {
  properties: MapProperty[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Fit the viewport to the markers whenever this value changes. */
  fitKey: string;
  onViewportChange?: () => void;
}

export const PropertyExplorerMap = forwardRef<ExplorerMapHandle, Props>(function PropertyExplorerMap(
  { properties, selectedId, onSelect, fitKey, onViewportChange },
  ref,
) {
  const { status, error } = useGoogleMaps();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const markersRef = useRef(new Map<string, google.maps.marker.AdvancedMarkerElement>());
  const infoRef = useRef<google.maps.InfoWindow | null>(null);
  const [infoContainer] = useState(() => (typeof document !== "undefined" ? document.createElement("div") : null));
  const [mapType, setMapType] = useState<MapTypeId>("hybrid");
  const [streetViewMsg, setStreetViewMsg] = useState<string | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onViewportRef = useRef(onViewportChange);
  onViewportRef.current = onViewportChange;

  // Create the map once the API is ready.
  useEffect(() => {
    if (status !== "ready" || !containerRef.current || mapRef.current) return;
    const map = new google.maps.Map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 4,
      mapId: MAP_ID,
      mapTypeId: mapType,
      mapTypeControl: false, // replaced by our segmented control
      streetViewControl: true,
      fullscreenControl: true,
      zoomControl: true,
      tilt: 0,
      clickableIcons: false,
      gestureHandling: "greedy",
    });
    mapRef.current = map;
    infoRef.current = new google.maps.InfoWindow({ content: infoContainer, maxWidth: 320 });
    infoRef.current.addListener("closeclick", () => onSelectRef.current(null));
    clustererRef.current = new MarkerClusterer({ map, markers: [] });
    // Only user drags count as "the viewport moved" (programmatic fits do not).
    map.addListener("dragend", () => onViewportRef.current?.());
    map.addListener("click", () => onSelectRef.current(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    mapRef.current?.setMapTypeId(mapType);
  }, [mapType]);

  // Rebuild markers when the result set changes.
  useEffect(() => {
    const map = mapRef.current;
    const clusterer = clustererRef.current;
    if (!map || !clusterer) return;
    clusterer.clearMarkers();
    markersRef.current.forEach((m) => (m.map = null));
    markersRef.current.clear();

    const markers = properties.map((p) => {
      const pin = new google.maps.marker.PinElement({
        background: TYPE_COLORS[p.type],
        borderColor: "#ffffff",
        glyphColor: "#ffffff",
        scale: 1.05,
      });
      const marker = new google.maps.marker.AdvancedMarkerElement({
        position: { lat: p.latitude, lng: p.longitude },
        title: `${p.name} – ${p.address}`,
        content: pin.element,
        gmpClickable: true,
      });
      marker.addListener("click", () => onSelectRef.current(p.id));
      markersRef.current.set(p.id, marker);
      return marker;
    });
    clusterer.addMarkers(markers);
  }, [properties, status]);

  // Fit to results when filters change (not when searching "this area").
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !properties.length) return;
    if (properties.length === 1) {
      map.setCenter({ lat: properties[0].latitude, lng: properties[0].longitude });
      map.setZoom(17);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    properties.forEach((p) => bounds.extend({ lat: p.latitude, lng: p.longitude }));
    map.fitBounds(bounds, 64);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, status]);

  // Open / close the preview popover.
  useEffect(() => {
    const info = infoRef.current;
    const map = mapRef.current;
    if (!info || !map) return;
    setStreetViewMsg(null);
    const marker = selectedId ? markersRef.current.get(selectedId) : null;
    if (!marker) {
      info.close();
      return;
    }
    info.open({ map, anchor: marker, shouldFocus: false });
  }, [selectedId, properties]);

  const openStreetView = useCallback((p: MapProperty) => {
    const map = mapRef.current;
    if (!map) return;
    new google.maps.StreetViewService().getPanorama(
      { location: { lat: p.latitude, lng: p.longitude }, radius: 75, source: google.maps.StreetViewSource.OUTDOOR },
      (data, svStatus) => {
        if (svStatus !== google.maps.StreetViewStatus.OK || !data?.location?.latLng) {
          setStreetViewMsg("Street View imagery is not available near this property.");
          return;
        }
        const pano = map.getStreetView();
        pano.setPosition(data.location.latLng);
        const heading = google.maps.geometry.spherical.computeHeading(data.location.latLng, new google.maps.LatLng(p.latitude, p.longitude));
        pano.setPov({ heading, pitch: 5 });
        pano.setVisible(true);
      },
    );
  }, []);

  useImperativeHandle(ref, () => ({
    getBbox: () => {
      const b = mapRef.current?.getBounds();
      if (!b) return null;
      const sw = b.getSouthWest();
      const ne = b.getNorthEast();
      return [sw.lat(), sw.lng(), ne.lat(), ne.lng()].map((n) => n.toFixed(6)).join(",");
    },
    focus: (id: string) => {
      const p = properties.find((x) => x.id === id);
      if (!p || !mapRef.current) return;
      mapRef.current.panTo({ lat: p.latitude, lng: p.longitude });
      if ((mapRef.current.getZoom() ?? 0) < 15) mapRef.current.setZoom(16);
    },
  }));

  const selected = properties.find((p) => p.id === selectedId) ?? null;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" aria-label="Property map" role="region" />
      <MapStatusOverlay status={status} error={error} />
      {status === "ready" && <MapTypeControl value={mapType} onChange={setMapType} className="absolute left-3 top-3 z-[5]" />}
      {status === "ready" && (
        <div className="absolute bottom-6 left-3 z-[5] rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-pop">
          <ul className="space-y-1 text-2xs text-slate-600">
            {(Object.keys(TYPE_COLORS) as PropertyType[]).map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ background: TYPE_COLORS[t] }} />
                {enumLabel(t)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {infoContainer && selected && createPortal(<PropertyPreview property={selected} onStreetView={() => openStreetView(selected)} streetViewMsg={streetViewMsg} />, infoContainer)}
    </div>
  );
});

function PropertyPreview({ property: p, onStreetView, streetViewMsg }: { property: MapProperty; onStreetView: () => void; streetViewMsg: string | null }) {
  const [imgFailed, setImgFailed] = useState(false);
  const img = assetUrl(p.imageUrl);
  return (
    <div className="w-[300px] font-sans text-slate-900">
      <div className="relative h-32 bg-slate-100">
        {img && !imgFailed ? (
          <img src={img} alt={p.name} className="h-full w-full object-cover" onError={() => setImgFailed(true)} />
        ) : (
          <div className="flex h-full items-center justify-center text-slate-400"><Building2 className="h-8 w-8" /></div>
        )}
        <span className="absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-2xs font-semibold text-white" style={{ background: TYPE_COLORS[p.type] }}>
          {enumLabel(p.type)}
        </span>
      </div>
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold leading-snug">{p.name}</p>
          <StatusBadge status={p.status} />
        </div>
        <p className="mt-0.5 text-xs text-slate-500">{p.address}</p>
        <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center">
          <div>
            <dt className="text-2xs text-slate-500">Units</dt>
            <dd className="text-sm font-semibold tabular-nums">{p.unitCount}</dd>
          </div>
          <div>
            <dt className="text-2xs text-slate-500">Occupancy</dt>
            <dd className="text-sm font-semibold tabular-nums">{formatPercent(p.occupancyRate, 0)}</dd>
          </div>
          <div>
            <dt className="text-2xs text-slate-500">Monthly</dt>
            <dd className="text-sm font-semibold tabular-nums text-emerald-600">{formatMoney(p.monthlyIncome)}</dd>
          </div>
        </dl>
        {streetViewMsg && <p className="mt-2 text-2xs text-amber-700">{streetViewMsg}</p>}
        <div className="mt-3 flex items-center gap-2">
          <Link href={`/properties/${p.id}`} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-800">
            View details <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <button type="button" onClick={onStreetView} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" title="Open Street View">
            <PersonStanding className="h-3.5 w-3.5" /> Street View
          </button>
        </div>
      </div>
    </div>
  );
}
