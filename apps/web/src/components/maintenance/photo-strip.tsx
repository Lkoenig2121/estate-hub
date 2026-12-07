"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import type { DocumentDto } from "@estatehub/types";
import { downloadUrl } from "@/components/documents/document-components";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";

/** Photo gallery for a maintenance request. `listPath` is /documents (staff) or /portal/documents (tenant). */
export function PhotoStrip({ requestId, listPath, canUpload, uploadPath, onUploaded }: { requestId: string; listPath: string; canUpload: boolean; uploadPath: string; onUploaded?: () => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const photos = useApi<DocumentDto[]>(listPath, { maintenanceRequestId: requestId, category: "MAINTENANCE_PHOTO", pageSize: 20 });
  const [uploading, setUploading] = useState(false);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("files", f));
    setUploading(true);
    try {
      await api.upload(uploadPath, form);
      toast.success("Photos added");
      photos.reload();
      onUploaded?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Photos" actions={canUpload && (<><input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files)} /><Button size="sm" variant="secondary" icon={<Camera className="h-3.5 w-3.5" />} loading={uploading} onClick={() => input.current?.click()}>Add photos</Button></>)} />
      <CardBody>
        {photos.data?.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.data.map((d) => (
              <a key={d.id} href={downloadUrl(d, true)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200">
                <img src={downloadUrl(d, true)} alt={d.name} className="aspect-square w-full object-cover" loading="lazy" />
              </a>
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-sm text-slate-500">No photos attached.</p>
        )}
      </CardBody>
    </Card>
  );
}
