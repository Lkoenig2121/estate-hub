"use client";

import { ReportView } from "@/components/analytics/report-view";
import { PageHeader } from "@/components/ui/misc";

export default function FinancialReportsPage() {
  return (
    <>
      <PageHeader title="Financial reports" description="Revenue, expenses, NOI, collections and property performance. Export any report to CSV." />
      <ReportView focus="financial" />
    </>
  );
}
