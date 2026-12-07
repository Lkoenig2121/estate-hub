"use client";

import { ExpensesPanel } from "@/components/finance/finance-components";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

export default function ExpensesPage() {
  return (
    <>
      <PageHeader title="Expenses" description="Operating expenses and capital improvements by property. Completed work orders with a cost are booked here automatically." />
      <Card>
        <ExpensesPanel />
      </Card>
    </>
  );
}
