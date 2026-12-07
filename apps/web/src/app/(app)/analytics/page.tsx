"use client";

import { ReportView } from "@/components/analytics/report-view";
import { PageHeader } from "@/components/ui/misc";

export default function AnalyticsPage() {
  return (
    <>
      <PageHeader title="Analytics" description="Portfolio value, occupancy, vacancy, collections, maintenance and property performance." />
      <ReportView focus="portfolio" />
    </>
  );
}
