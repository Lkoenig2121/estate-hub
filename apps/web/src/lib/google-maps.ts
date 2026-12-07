"use client";

import { Loader } from "@googlemaps/js-api-loader";
import { useEffect, useState } from "react";

/**
 * Google Maps JavaScript API bootstrap. The browser key comes from
 * NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (restrict it by HTTP referrer in Google
 * Cloud). Never hardcode keys.
 */
export const MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
/** Advanced markers need a Map ID; Google's DEMO_MAP_ID works for development. */
export const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";

export type MapsStatus = "missing-key" | "loading" | "ready" | "error";

let loadPromise: Promise<void> | null = null;
let authFailed = false;
const authListeners = new Set<() => void>();

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

export function loadGoogleMaps(): Promise<void> {
  if (!MAPS_API_KEY) return Promise.reject(new Error("missing-key"));
  if (!loadPromise) {
    // Called by the Maps API when the key is invalid, restricted or billing is disabled.
    window.gm_authFailure = () => {
      authFailed = true;
      authListeners.forEach((l) => l());
    };
    const loader = new Loader({ apiKey: MAPS_API_KEY, version: "weekly" });
    loadPromise = Promise.all([
      loader.importLibrary("maps"),
      loader.importLibrary("marker"),
      loader.importLibrary("places"),
      loader.importLibrary("geocoding"),
      loader.importLibrary("streetView"),
      loader.importLibrary("geometry"),
    ]).then(() => undefined);
    loadPromise.catch(() => {
      loadPromise = null;
    });
  }
  return loadPromise;
}

export function useGoogleMaps(): { status: MapsStatus; error: string | null } {
  const [status, setStatus] = useState<MapsStatus>(MAPS_API_KEY ? "loading" : "missing-key");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!MAPS_API_KEY) return;
    let alive = true;
    const onAuthFail = () => {
      if (!alive) return;
      setStatus("error");
      setError("Google rejected the Maps API key. Check that the Maps JavaScript API is enabled, billing is active and the key allows this domain.");
    };
    if (authFailed) onAuthFail();
    authListeners.add(onAuthFail);
    loadGoogleMaps()
      .then(() => alive && !authFailed && setStatus("ready"))
      .catch((err: Error) => {
        if (!alive) return;
        setStatus("error");
        setError(err.message || "The Google Maps script failed to load. Check your network connection.");
      });
    return () => {
      alive = false;
      authListeners.delete(onAuthFail);
    };
  }, []);

  return { status, error };
}

export type MapTypeId = "roadmap" | "satellite" | "hybrid" | "terrain";

/** Approximate geodesic area of a polygon ring (lng/lat pairs) in square meters. */
export function ringAreaSqm(path: google.maps.LatLng[]): number {
  return google.maps.geometry.spherical.computeArea(path);
}

export const SQM_PER_ACRE = 4046.8564224;
export const SQFT_PER_SQM = 10.7639104;
