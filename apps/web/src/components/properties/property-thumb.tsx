"use client";

import { useState } from "react";
import { Building2 } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { cn } from "@/lib/cn";

/** Property photo with a graceful placeholder when missing or failing to load. */
export function PropertyThumb({ src, alt, className }: { src: string | null | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = assetUrl(src);
  if (!url || failed) {
    return (
      <div className={cn("flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400", className)} aria-label={alt}>
        <Building2 className="h-1/3 max-h-8 w-1/3 max-w-8" />
      </div>
    );
  }
  return <img src={url} alt={alt} className={cn("object-cover", className)} loading="lazy" onError={() => setFailed(true)} />;
}
