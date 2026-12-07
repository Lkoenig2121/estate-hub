"use client";

import { useEffect, useRef, useState } from "react";
import { Info, MapPin, PenLine, RotateCcw, Trash2, Undo2 } from "lucide-react";
import type { PolygonGeoJSON, PropertyDetail } from "@estatehub/types";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { MAP_ID, SQFT_PER_SQM, SQM_PER_ACRE, useGoogleMaps, type MapTypeId } from "@/lib/google-maps";
import { MapStatusOverlay, MissingCoordinates } from "./map-states";
import { MapTypeControl } from "./map-type-control";

type Mode = "view" | "draw" | "pin";

const BOUNDARY_STYLE = { strokeColor: "#34d399", strokeWeight: 2.5, fillColor: "#10b981", fillOpacity: 0.18 };

interface Props {
  property: PropertyDetail;
  canEditBoundary: boolean;
  canEditLocation: boolean;
  onChanged: () => void;
}

function toGeoJSON(path: google.maps.MVCArray<google.maps.LatLng>): PolygonGeoJSON {
  const ring = path.getArray().map((p) => [Number(p.lng().toFixed(7)), Number(p.lat().toFixed(7))] as [number, number]);
  ring.push([...ring[0]] as [number, number]);
  return { type: "Polygon", coordinates: [ring] };
}

function fromGeoJSON(g: PolygonGeoJSON): google.maps.LatLng[] {
  const ring = g.coordinates[0];
  return ring.slice(0, -1).map(([lng, lat]) => new google.maps.LatLng(lat, lng));
}

function describeArea(sqm: number) {
  return `${formatNumber(Math.round(sqm * SQFT_PER_SQM))} sq ft · ${(sqm / SQM_PER_ACRE).toFixed(2)} acres`;
}

export function PropertyLocationMap({ property, canEditBoundary, canEditLocation, onChanged }: Props) {
  const toast = useToast();
  const { status, error } = useGoogleMaps();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const polygonRef = useRef<google.maps.Polygon | null>(null);
  const clickListener = useRef<google.maps.MapsEventListener | null>(null);
  const [mapType, setMapType] = useState<MapTypeId>("satellite");
  const [mode, setMode] = useState<Mode>("view");
  const [points, setPoints] = useState(0);
  const [area, setArea] = useState<number | null>(null);
  const [pin, setPin] = useState<google.maps.LatLngLiteral | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loc = property.location;

  // Map setup
  useEffect(() => {
    if (status !== "ready" || !containerRef.current || mapRef.current) return;
    const map = new google.maps.Map(containerRef.current, {
      center: loc ? { lat: loc.latitude, lng: loc.longitude } : { lat: 39.5, lng: -98.35 },
      zoom: loc ? 19 : 4,
      mapId: MAP_ID,
      mapTypeId: mapType,
      mapTypeControl: false,
      streetViewControl: true,
      fullscreenControl: true,
      tilt: 0,
      clickableIcons: false,
    });
    mapRef.current = map;
    if (!loc) {
      // Center on the address using the browser-side Geocoder (best effort).
      const address = [property.addressLine1, property.city, property.state, property.postalCode].join(", ");
      new google.maps.Geocoder().geocode({ address }).then(
        (res) => {
          const first = res.results[0];
          if (first) {
            map.setCenter(first.geometry.location);
            map.setZoom(18);
          }
        },
        () => undefined,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => mapRef.current?.setMapTypeId(mapType), [mapType]);

  // Marker + saved boundary (view mode)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "view") return;
    if (markerRef.current) markerRef.current.map = null;
    if (loc) {
      markerRef.current = new google.maps.marker.AdvancedMarkerElement({
        map,
        position: { lat: loc.latitude, lng: loc.longitude },
        title: property.name,
        content: new google.maps.marker.PinElement({ background: "#121d35", borderColor: "#ffffff", glyphColor: "#34d399" }).element,
      });
      map.setCenter({ lat: loc.latitude, lng: loc.longitude });
    }
    polygonRef.current?.setMap(null);
    polygonRef.current = null;
    if (property.boundary) {
      polygonRef.current = new google.maps.Polygon({ map, paths: fromGeoJSON(property.boundary.geojson), ...BOUNDARY_STYLE, clickable: false });
    }
  }, [status, mode, loc, property.boundary, property.name]);

  const cleanupEditing = () => {
    clickListener.current?.remove();
    clickListener.current = null;
    mapRef.current?.setOptions({ draggableCursor: null });
  };

  const startDrawing = () => {
    const map = mapRef.current;
    if (!map) return;
    setMode("draw");
    setSaveError(null);
    polygonRef.current?.setMap(null);
    const initial = property.boundary ? fromGeoJSON(property.boundary.geojson) : [];
    const polygon = new google.maps.Polygon({ map, paths: initial, editable: true, draggable: false, ...BOUNDARY_STYLE, fillOpacity: 0.25 });
    polygonRef.current = polygon;
    const path = polygon.getPath();
    const update = () => {
      setPoints(path.getLength());
      setArea(path.getLength() >= 3 ? google.maps.geometry.spherical.computeArea(path) : null);
    };
    ["insert_at", "remove_at", "set_at"].forEach((evt) => path.addListener(evt, update));
    update();
    map.setOptions({ draggableCursor: "crosshair" });
    clickListener.current = map.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && path.push(e.latLng));
    // Right-click a vertex to delete it.
    polygon.addListener("contextmenu", (e: google.maps.PolyMouseEvent) => {
      if (e.vertex !== undefined && path.getLength() > 3) path.removeAt(e.vertex);
    });
  };

  const startPin = () => {
    const map = mapRef.current;
    if (!map) return;
    setMode("pin");
    setSaveError(null);
    if (markerRef.current) markerRef.current.map = null;
    const start = loc ? { lat: loc.latitude, lng: loc.longitude } : map.getCenter()?.toJSON() ?? null;
    const marker = new google.maps.marker.AdvancedMarkerElement({
      map,
      position: start,
      gmpDraggable: true,
      title: "Drag or click the map to place the property",
      content: new google.maps.marker.PinElement({ background: "#f59e0b", borderColor: "#ffffff", glyphColor: "#ffffff", scale: 1.2 }).element,
    });
    markerRef.current = marker;
    setPin(start);
    marker.addListener("dragend", () => {
      const p = marker.position as google.maps.LatLngLiteral | null;
      if (p) setPin({ lat: Number(p.lat), lng: Number(p.lng) });
    });
    map.setOptions({ draggableCursor: "crosshair" });
    clickListener.current = map.addListener("click", (e: google.maps.MapMouseEvent) => {
      if (!e.latLng) return;
      marker.position = e.latLng;
      setPin(e.latLng.toJSON());
    });
  };

  const cancel = () => {
    cleanupEditing();
    polygonRef.current?.setMap(null);
    polygonRef.current = null;
    setMode("view");
    setPin(null);
    setSaveError(null);
  };

  const saveBoundary = async () => {
    const polygon = polygonRef.current;
    if (!polygon || polygon.getPath().getLength() < 3) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.put(`/properties/${property.id}/boundary`, { geojson: toGeoJSON(polygon.getPath()) });
      cleanupEditing();
      polygon.setMap(null);
      polygonRef.current = null;
      setMode("view");
      toast.success("Boundary saved");
      onChanged();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  const savePin = async () => {
    if (!pin) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.patch(`/properties/${property.id}`, { latitude: pin.lat, longitude: pin.lng });
      cleanupEditing();
      setMode("view");
      setPin(null);
      toast.success("Location updated");
      onChanged();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  const regeocode = async () => {
    try {
      const res = await api.patch<PropertyDetail & { geocoding: string }>(`/properties/${property.id}`, { regeocode: true });
      if (res.location) toast.success("Address geocoded");
      else toast.error(res.geocoding === "NOT_CONFIGURED" ? "Server-side geocoding is not configured (GOOGLE_MAPS_SERVER_KEY). Place the pin manually." : "The address could not be geocoded. Place the pin manually.");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          {loc ? (
            <>
              {loc.latitude.toFixed(6)}, {loc.longitude.toFixed(6)} · source: {loc.source.replace("_", " ").toLowerCase()} · {formatDateTime(loc.geocodedAt)}
            </>
          ) : (
            <span className="text-amber-700">This property has no coordinates.</span>
          )}
        </div>
        {mode === "view" && status === "ready" && (
          <div className="flex flex-wrap gap-2">
            {canEditLocation && (
              <Button variant="secondary" size="sm" icon={<MapPin className="h-3.5 w-3.5" />} onClick={startPin}>
                {loc ? "Adjust pin" : "Place pin"}
              </Button>
            )}
            {canEditBoundary && loc && (
              <Button variant="secondary" size="sm" icon={<PenLine className="h-3.5 w-3.5" />} onClick={startDrawing}>
                {property.boundary ? "Edit boundary" : "Draw boundary"}
              </Button>
            )}
            {canEditBoundary && property.boundary && (
              <Button variant="ghost" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(true)}>Remove boundary</Button>
            )}
          </div>
        )}
      </div>

      {mode === "draw" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <span>
            Click the map to add corners · drag handles to adjust · right-click a corner to delete it.{" "}
            <strong>{points} points</strong>
            {area !== null && <> · {describeArea(area)}</>}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" icon={<Undo2 className="h-3.5 w-3.5" />} disabled={!points} onClick={() => polygonRef.current?.getPath().pop()}>Undo</Button>
            <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!points} onClick={() => polygonRef.current?.getPath().clear()}>Clear</Button>
            <Button variant="secondary" size="sm" onClick={cancel}>Cancel</Button>
            <Button variant="success" size="sm" loading={saving} disabled={points < 3} onClick={saveBoundary}>Save boundary</Button>
          </div>
        </div>
      )}
      {mode === "pin" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>Click the map or drag the pin to the property. {pin && <span className="tabular-nums">({pin.lat.toFixed(6)}, {pin.lng.toFixed(6)})</span>}</span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={cancel}>Cancel</Button>
            <Button size="sm" loading={saving} disabled={!pin} onClick={savePin}>Save location</Button>
          </div>
        </div>
      )}
      <FormError error={saveError} />

      <div className="relative h-[520px] overflow-hidden rounded-xl border border-slate-200">
        <div ref={containerRef} className="h-full w-full" />
        <MapStatusOverlay status={status} error={error} />
        {status === "ready" && <MapTypeControl value={mapType} onChange={setMapType} className="absolute left-3 top-3 z-[5]" />}
        {status !== "ready" && !loc && (
          <div className="absolute inset-x-0 bottom-0 z-20 bg-white/95">
            <MissingCoordinates>
              {canEditLocation && <Button variant="secondary" size="sm" onClick={regeocode}>Retry geocoding</Button>}
            </MissingCoordinates>
          </div>
        )}
        {status === "ready" && !loc && mode === "view" && (
          <div className="absolute inset-x-3 bottom-3 z-[5] rounded-xl bg-white/95 shadow-pop">
            <MissingCoordinates>
              {canEditLocation && (
                <>
                  <Button size="sm" onClick={startPin}>Place pin on map</Button>
                  <Button variant="secondary" size="sm" onClick={regeocode}>Retry geocoding</Button>
                </>
              )}
            </MissingCoordinates>
          </div>
        )}
      </div>

      {property.boundary && mode === "view" && (
        <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <p>
            <strong className="text-slate-800">User-drawn outline for reference only — not a legally verified parcel boundary.</strong>{" "}
            {property.boundary.areaSqm ? `Approximate area ${describeArea(property.boundary.areaSqm)}. ` : ""}
            Drawn by {property.boundary.drawnBy ?? "unknown"} on {formatDateTime(property.boundary.updatedAt)}.
            Consult the county appraisal district or a licensed surveyor for official parcel lines.
          </p>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Remove boundary?"
        confirmLabel="Remove"
        onConfirm={async () => {
          await api.delete(`/properties/${property.id}/boundary`);
          toast.success("Boundary removed");
          onChanged();
        }}
      >
        The drawn outline for {property.name} will be deleted. This is recorded in the audit log.
      </ConfirmDialog>
    </div>
  );
}
