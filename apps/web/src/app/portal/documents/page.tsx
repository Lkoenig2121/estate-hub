"use client";

import { Download, Eye } from "lucide-react";
import type { DocumentDto } from "@estatehub/types";
import { DocIcon, downloadUrl } from "@/components/documents/document-components";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, Pagination } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { useApi } from "@/hooks/use-api";
import { useListState } from "@/hooks/use-list-state";
import { enumLabel, formatBytes, formatDate } from "@/lib/format";

export default function PortalDocumentsPage() {
  const list = useListState({}, 25);
  const { data, meta, error, loading, reload } = useApi<DocumentDto[]>("/portal/documents", list.query);
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Documents</h1>
      <Card>
        <CardHeader title="Shared with you" description="Your lease, renewals, notices and photos from your maintenance requests." />
        <DataTable
          rows={data}
          loading={loading}
          error={error}
          onRetry={reload}
          rowKey={(d) => d.id}
          empty={<EmptyState title="No documents yet" description="Documents your property manager shares with you will appear here." />}
          columns={[
            { key: "n", header: "Document", cell: (d) => <span className="flex items-center gap-2"><DocIcon mime={d.mimeType} /><span className="font-medium text-slate-900">{d.name}</span></span> },
            { key: "c", header: "Type", cell: (d) => enumLabel(d.category) },
            { key: "s", header: "Size", cell: (d) => formatBytes(d.sizeBytes) },
            { key: "d", header: "Added", cell: (d) => formatDate(d.createdAt) },
            {
              key: "a",
              header: <span className="sr-only">Actions</span>,
              align: "right",
              cell: (d) => (
                <div className="flex justify-end gap-1">
                  <a href={downloadUrl(d, true)} target="_blank" rel="noreferrer" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`View ${d.name}`}><Eye className="h-4 w-4" /></a>
                  <a href={downloadUrl(d)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Download ${d.name}`}><Download className="h-4 w-4" /></a>
                </div>
              ),
            },
          ]}
        />
        <Pagination meta={meta} onPage={list.setPage} />
      </Card>
    </div>
  );
}
