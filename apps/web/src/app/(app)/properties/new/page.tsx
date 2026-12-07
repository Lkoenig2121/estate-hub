"use client";

import { PropertyForm } from "@/components/properties/property-form";
import { PageHeader } from "@/components/ui/misc";

export default function NewPropertyPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Add property" breadcrumbs={[{ label: "Properties", href: "/properties" }, { label: "New" }]} />
      <PropertyForm />
    </div>
  );
}
