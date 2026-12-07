"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { useGoogleMaps } from "@/lib/google-maps";

export interface SelectedPlace {
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  latitude: number;
  longitude: number;
  placeId: string | null;
  formattedAddress: string;
}

type AddressComponent = { longText?: string | null; shortText?: string | null; types: string[] };

function parseComponents(components: AddressComponent[]) {
  const get = (type: string, short = false) => {
    const c = components.find((x) => x.types.includes(type));
    return (short ? c?.shortText : c?.longText) ?? "";
  };
  return {
    addressLine1: [get("street_number"), get("route")].filter(Boolean).join(" "),
    city: get("locality") || get("postal_town") || get("sublocality") || get("administrative_area_level_2"),
    state: get("administrative_area_level_1", true),
    postalCode: get("postal_code"),
    country: get("country", true) || "US",
  };
}

/**
 * Google Places address search using the current PlaceAutocompleteElement.
 * Selecting a suggestion fills the address fields and coordinates. If Maps is
 * unavailable the component renders nothing and the address is typed manually
 * (the API geocodes it server-side when a key is configured).
 */
export function AddressAutocomplete({ onSelect }: { onSelect: (place: SelectedPlace) => void }) {
  const { status } = useGoogleMaps();
  const hostRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status !== "ready" || !hostRef.current) return;
    const host = hostRef.current;
    let element: HTMLElement | null = null;
    try {
      const Ctor = (google.maps.places as unknown as { PlaceAutocompleteElement?: new (opts: object) => HTMLElement }).PlaceAutocompleteElement;
      if (!Ctor) throw new Error("PlaceAutocompleteElement unavailable");
      element = new Ctor({ includedRegionCodes: ["us"] });
      element.style.width = "100%";
      element.setAttribute("placeholder", "Search for an address…");
      host.appendChild(element);

      const handle = async (place: { fetchFields: (o: object) => Promise<unknown>; id?: string; formattedAddress?: string | null; location?: google.maps.LatLng | null; addressComponents?: AddressComponent[] }) => {
        await place.fetchFields({ fields: ["formattedAddress", "location", "addressComponents", "id"] });
        if (!place.location) return;
        onSelectRef.current({
          ...parseComponents(place.addressComponents ?? []),
          latitude: place.location.lat(),
          longitude: place.location.lng(),
          placeId: place.id ?? null,
          formattedAddress: place.formattedAddress ?? "",
        });
      };
      // Current event name ("gmp-select") and the earlier one ("gmp-placeselect").
      element.addEventListener("gmp-select", (e: Event) => {
        const prediction = (e as unknown as { placePrediction?: { toPlace: () => Parameters<typeof handle>[0] } }).placePrediction;
        if (prediction) void handle(prediction.toPlace());
      });
      element.addEventListener("gmp-placeselect", (e: Event) => {
        const place = (e as unknown as { place?: Parameters<typeof handle>[0] }).place;
        if (place) void handle(place);
      });
    } catch {
      setFailed(true);
    }
    return () => {
      if (element && host.contains(element)) host.removeChild(element);
    };
  }, [status]);

  if (status === "missing-key" || status === "error" || failed) return null;
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <MapPin className="h-3.5 w-3.5" /> Find the address with Google Places (fills the fields and coordinates)
      </p>
      <div ref={hostRef} className="min-h-9" />
    </div>
  );
}
