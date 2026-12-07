"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { NotificationSettings, Organization } from "@estatehub/types";
import { useSession } from "@/components/providers/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/card";
import { Checkbox, Field, FormError, FormGrid, Input, fieldErrors } from "@/components/ui/form";
import { Notice } from "@/components/ui/misc";
import { AsyncContent } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { enumLabel, formatDate } from "@/lib/format";

interface Billing {
  plan: string;
  stripeCustomerId: string | null;
  stripeConfigured: boolean;
  usage: { properties: number; units: number; members: number };
}

function OrgForm({ org, canEdit, onSaved }: { org: Organization; canEdit: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ name: org.name, email: org.email ?? "", phone: org.phone ?? "", addressLine1: org.addressLine1 ?? "", city: org.city ?? "", state: org.state ?? "", postalCode: org.postalCode ?? "", timezone: org.timezone, currency: org.currency });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { run, pending, error } = useAction(() => api.patch("/organizations/current", v));
  const errors = fieldErrors(error);
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        if (await run()) {
          toast.success("Organization saved");
          onSaved();
        }
      }}
    >
      <fieldset disabled={!canEdit} className="space-y-4">
        <FormGrid cols={3}>
          <Field label="Organization name" error={errors.name} required className="sm:col-span-2">{(p) => <Input {...p} value={v.name} onChange={set("name")} />}</Field>
          <Field label="Slug">{(p) => <Input {...p} value={org.slug} disabled />}</Field>
          <Field label="Contact email" error={errors.email}>{(p) => <Input {...p} type="email" value={v.email} onChange={set("email")} />}</Field>
          <Field label="Phone" error={errors.phone}>{(p) => <Input {...p} value={v.phone} onChange={set("phone")} />}</Field>
          <Field label="Currency" error={errors.currency}>{(p) => <Input {...p} value={v.currency} onChange={set("currency")} maxLength={3} />}</Field>
          <Field label="Address" error={errors.addressLine1} className="sm:col-span-3">{(p) => <Input {...p} value={v.addressLine1} onChange={set("addressLine1")} />}</Field>
          <Field label="City" error={errors.city}>{(p) => <Input {...p} value={v.city} onChange={set("city")} />}</Field>
          <Field label="State" error={errors.state}>{(p) => <Input {...p} value={v.state} onChange={set("state")} />}</Field>
          <Field label="ZIP" error={errors.postalCode}>{(p) => <Input {...p} value={v.postalCode} onChange={set("postalCode")} />}</Field>
          <Field label="Time zone" error={errors.timezone} className="sm:col-span-3">{(p) => <Input {...p} value={v.timezone} onChange={set("timezone")} placeholder="America/Chicago" />}</Field>
        </FormGrid>
      </fieldset>
      {!Object.keys(errors).length && <FormError error={error} />}
      {canEdit && <div className="flex justify-end"><Button type="submit" loading={pending}>Save organization</Button></div>}
    </form>
  );
}

function NotificationsForm({ settings, canEdit, onSaved }: { settings: NotificationSettings; canEdit: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState(settings);
  useEffect(() => setV(settings), [settings]);
  const { run, pending, error } = useAction(() => api.put("/organizations/current/notification-settings", v));
  return (
    <div className="space-y-4">
      <fieldset disabled={!canEdit} className="space-y-3">
        <Field label="Lease expiration notice (days before end)" hint="In-app notifications are sent to owners, managers and the tenant.">
          {(p) => <Input {...p} type="number" min={7} max={180} className="max-w-[120px]" value={v.leaseExpiringDays} onChange={(e) => setV((s) => ({ ...s, leaseExpiringDays: Number(e.target.value) }))} />}
        </Field>
        <Checkbox label="Maintenance updates" description="Notify staff about new and updated maintenance requests" checked={v.emailOnMaintenance} onChange={(e) => setV((s) => ({ ...s, emailOnMaintenance: e.target.checked }))} />
        <Checkbox label="Payments" description="Notify when payments are received" checked={v.emailOnPayment} onChange={(e) => setV((s) => ({ ...s, emailOnPayment: e.target.checked }))} />
        <Checkbox label="Applications" description="Notify when a rental application is submitted" checked={v.emailOnApplication} onChange={(e) => setV((s) => ({ ...s, emailOnApplication: e.target.checked }))} />
        <Checkbox label="Weekly digest" description="Portfolio summary every Monday (requires an email provider)" checked={v.weeklyDigest} onChange={(e) => setV((s) => ({ ...s, weeklyDigest: e.target.checked }))} />
      </fieldset>
      <Notice>Notifications are delivered in-app. Email delivery preferences are stored and take effect once an email provider is connected.</Notice>
      <FormError error={error} />
      {canEdit && <div className="flex justify-end"><Button loading={pending} onClick={async () => { if (await run()) { toast.success("Notification settings saved"); onSaved(); } }}>Save notifications</Button></div>}
    </div>
  );
}

export default function OrganizationSettingsPage() {
  const { can } = useSession();
  const state = useApi<Organization>("/organizations/current");
  const billing = useApi<Billing>(can("billing:manage") ? "/organizations/current/billing" : null);
  return (
    <AsyncContent state={state}>
      {(org) => (
        <>
          <Card>
            <CardHeader title="Organization" description={`Created ${formatDate(org.createdAt)} · ${org.counts.properties} properties · ${org.counts.units} units · ${org.counts.members} members`} />
            <CardBody><OrgForm org={org} canEdit={can("org:manage")} onSaved={state.reload} /></CardBody>
          </Card>
          <Card>
            <CardHeader title="Notification settings" />
            <CardBody><NotificationsForm settings={org.notificationSettings} canEdit={can("org:manage")} onSaved={state.reload} /></CardBody>
          </Card>
          {billing.data && (
            <Card>
              <CardHeader title="Billing" description="Subscription billing architecture" actions={<Badge tone="navy">{enumLabel(billing.data.plan)} plan</Badge>} />
              <CardBody className="space-y-4">
                <DescriptionList
                  columns={3}
                  items={[
                    { label: "Properties", value: billing.data.usage.properties },
                    { label: "Units", value: billing.data.usage.units },
                    { label: "Members", value: billing.data.usage.members },
                    { label: "Stripe customer", value: billing.data.stripeCustomerId ?? "Not created" },
                    { label: "Stripe configured", value: billing.data.stripeConfigured ? "Yes" : "No" },
                  ]}
                />
                <Notice>The plan and Stripe customer are stored per organization so subscription billing can be attached later. No subscription is charged in this version.</Notice>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </AsyncContent>
  );
}
