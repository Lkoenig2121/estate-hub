import { env } from "../config/env";
import { integrationError } from "../lib/errors";

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  placeId: string | null;
}

export interface Geocoder {
  readonly configured: boolean;
  geocode(address: string): Promise<GeocodeResult | null>;
}

interface GoogleGeocodeResponse {
  status: string;
  error_message?: string;
  results: {
    formatted_address: string;
    place_id: string;
    geometry: { location: { lat: number; lng: number } };
  }[];
}

/** Google Geocoding API (server-side key). */
export class GoogleGeocoder implements Geocoder {
  readonly configured: boolean;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.configured = Boolean(apiKey);
  }

  async geocode(address: string): Promise<GeocodeResult | null> {
    if (!this.apiKey) return null;
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", address);
    url.searchParams.set("key", this.apiKey);

    let body: GoogleGeocodeResponse;
    try {
      const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(8000) });
      body = (await res.json()) as GoogleGeocodeResponse;
    } catch (err) {
      console.warn("[geocoding] request failed:", (err as Error).message);
      throw integrationError("The geocoding service could not be reached. Try again or place the pin manually.");
    }

    if (body.status === "ZERO_RESULTS") return null;
    if (body.status !== "OK") {
      console.warn(`[geocoding] Google returned ${body.status}: ${body.error_message ?? ""}`);
      throw integrationError(`Geocoding failed (${body.status}). Check GOOGLE_MAPS_SERVER_KEY or place the pin manually.`);
    }
    const top = body.results[0];
    return {
      latitude: top.geometry.location.lat,
      longitude: top.geometry.location.lng,
      formattedAddress: top.formatted_address,
      placeId: top.place_id ?? null,
    };
  }
}

export const geocoder: Geocoder = new GoogleGeocoder(env.GOOGLE_MAPS_SERVER_KEY);

export function formatAddress(p: {
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string | null;
}): string {
  return [p.addressLine1, p.addressLine2, p.city, `${p.state} ${p.postalCode}`.trim(), p.country]
    .filter(Boolean)
    .join(", ");
}
