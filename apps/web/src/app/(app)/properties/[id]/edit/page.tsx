"use client";

import { use } from "react";
import type { PropertyDetail } from "@estatehub/types";
import { PropertyForm } from "@/components/properties/property-form";
import { PageHeader } from "@/components/ui/misc";
import { AsyncContent } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";

export default function EditPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const state = useApi<PropertyDetail>(`/properties/${id}`);
  return (
    <div className="mx-auto max-w-4xl">
      <AsyncContent state={state}>
        {(p) => (
          <>
            <PageHeader title={`Edit ${p.name}`} breadcrumbs={[{ label: "Properties", href: "/properties" }, { label: p.name, href: `/properties/${p.id}` }, { label: "Edit" }]} />
            <PropertyForm property={p} />
          </>
        )}
      </AsyncContent>
    </div>
  );
}
