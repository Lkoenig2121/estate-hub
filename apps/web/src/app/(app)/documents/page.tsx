"use client";

import { DocumentsPanel } from "@/components/documents/document-components";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        title="Documents"
        description="Rental agreements, renewals, inspection reports, insurance, ownership records, applications and maintenance invoices. Files are stored in object storage and served only after a permission check."
      />
      <Card>
        <DocumentsPanel />
      </Card>
    </>
  );
}
