"use client";

import { useState } from "react";
import { Copy, UserPlus } from "lucide-react";
import { assignableRoles, type InvitationCreated, type Member, type PendingInvitation, type Ref } from "@estatehub/types";
import { useSession } from "@/components/providers/session-provider";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Checkbox, Field, FormError, Input, Select, fieldErrors } from "@/components/ui/form";
import { Avatar, Notice } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { DataTable } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAction, useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { enumLabel, formatDate, timeAgo } from "@/lib/format";

function AccessModal({ member, onClose, onSaved }: { member: Member; onClose: () => void; onSaved: () => void }) {
  const { session } = useSession();
  const { data: properties } = useApi<Ref[]>("/properties/options");
  const [role, setRole] = useState<string>(member.role);
  const [status, setStatus] = useState<string>(member.status);
  const [scope, setScope] = useState<string>(member.propertyScope);
  const [ids, setIds] = useState<string[]>(member.propertyIds);
  const { run, pending, error } = useAction(() => api.patch(`/organizations/current/members/${member.id}`, { role, status, propertyScope: scope, propertyIds: scope === "ASSIGNED" ? ids : undefined }));
  const self = member.user.id === session.user.id;
  return (
    <Modal open onClose={onClose} title={`Access · ${member.user.firstName} ${member.user.lastName}`} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={pending} onClick={async () => { if (await run()) { onSaved(); onClose(); } }}>Save access</Button></>}>
      <div className="space-y-4">
        {self && <Notice tone="warning">You cannot change your own role or status.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role">{(p) => <Select {...p} disabled={self} value={role} onChange={(e) => setRole(e.target.value)} options={assignableRoles(session.role!).filter((r) => r !== "TENANT" || member.role === "TENANT").map((r) => ({ value: r, label: enumLabel(r) }))} />}</Field>
          <Field label="Status" hint="Suspending signs the user out of this organization.">{(p) => <Select {...p} disabled={self} value={status} onChange={(e) => setStatus(e.target.value)} options={["ACTIVE", "SUSPENDED"]} />}</Field>
        </div>
        {role === "MANAGER" && (
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <p className="text-sm font-medium">Property access</p>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={scope === "ALL"} onChange={() => setScope("ALL")} /> All properties</label>
              <label className="flex items-center gap-2"><input type="radio" checked={scope === "ASSIGNED"} onChange={() => setScope("ASSIGNED")} /> Only assigned properties</label>
            </div>
            {scope === "ASSIGNED" && (
              <div className="grid max-h-60 gap-2 overflow-y-auto sm:grid-cols-2">
                {properties?.map((p) => (
                  <Checkbox key={p.id} label={p.name} checked={ids.includes(p.id)} onChange={(e) => setIds((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)))} />
                ))}
              </div>
            )}
          </div>
        )}
        <FormError error={error} />
      </div>
    </Modal>
  );
}

export default function UsersPage() {
  const { session, can } = useSession();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ members: Member[]; invitations: PendingInvitation[] }>("/organizations/current/members");
  const [inviting, setInviting] = useState(false);
  const [invite, setInvite] = useState({ email: "", role: "MANAGER" });
  const [created, setCreated] = useState<InvitationCreated | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const send = useAction(() => api.post<InvitationCreated>("/organizations/current/invitations", invite));
  const inviteErrors = fieldErrors(send.error);
  const manage = can("member:manage");

  return (
    <>
      <Card>
        <CardHeader title="Members" description="People with access to this organization" actions={manage && <Button size="sm" icon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setInviting(true)}>Invite user</Button>} />
        <DataTable
          rows={data?.members}
          loading={loading}
          error={error}
          onRetry={reload}
          rowKey={(m) => m.id}
          columns={[
            { key: "u", header: "User", cell: (m) => <div className="flex items-center gap-3"><Avatar name={`${m.user.firstName} ${m.user.lastName}`} /><div><p className="font-medium text-slate-900">{m.user.firstName} {m.user.lastName}{m.user.id === session.user.id && <span className="ml-1.5 text-xs text-slate-400">(you)</span>}</p><p className="text-xs text-slate-500">{m.user.email}</p></div></div> },
            { key: "r", header: "Role", cell: (m) => <Badge tone={m.role === "OWNER" ? "navy" : m.role === "MANAGER" ? "blue" : "gray"}>{enumLabel(m.role)}</Badge> },
            { key: "a", header: "Property access", cell: (m) => (m.role === "MANAGER" ? (m.propertyScope === "ALL" ? "All properties" : `${m.propertyIds.length} assigned`) : m.role === "TENANT" ? "Own lease only" : "All properties") },
            { key: "l", header: "Last sign-in", cell: (m) => (m.user.lastLoginAt ? timeAgo(m.user.lastLoginAt) : "Never") },
            { key: "s", header: "Status", cell: (m) => <StatusBadge status={m.status} /> },
            {
              key: "x",
              header: <span className="sr-only">Actions</span>,
              align: "right",
              cell: (m) =>
                manage && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(m)}>Manage</Button>
                    {m.user.id !== session.user.id && <Button size="sm" variant="ghost" onClick={() => setRemoving(m)}>Remove</Button>}
                  </div>
                ),
            },
          ]}
        />
      </Card>

      {Boolean(data?.invitations.length) && (
        <Card>
          <CardHeader title="Pending invitations" />
          <DataTable
            rows={data?.invitations}
            rowKey={(i) => i.id}
            columns={[
              { key: "e", header: "Email", cell: (i) => i.email },
              { key: "r", header: "Role", cell: (i) => enumLabel(i.role) },
              { key: "b", header: "Invited by", cell: (i) => i.invitedBy ?? "—" },
              { key: "x", header: "Expires", cell: (i) => formatDate(i.expiresAt) },
              { key: "a", header: <span className="sr-only">Actions</span>, align: "right", cell: (i) => manage && <Button size="sm" variant="ghost" onClick={async () => { try { await api.delete(`/organizations/current/invitations/${i.id}`); toast.success("Invitation revoked"); reload(); } catch (e) { toast.error(errorMessage(e)); } }}>Revoke</Button> },
            ]}
          />
        </Card>
      )}

      <Modal open={inviting} onClose={() => setInviting(false)} title="Invite user" description="Tenants are invited from their tenant profile so the portal account is linked to the right lease." footer={<><Button variant="secondary" onClick={() => setInviting(false)}>Cancel</Button><Button loading={send.pending} onClick={async () => { const res = await send.run(); if (res) { setInviting(false); setCreated(res); setInvite({ email: "", role: "MANAGER" }); reload(); } }}>Create invitation</Button></>}>
        <div className="space-y-4">
          <Field label="Email" error={inviteErrors.email} required>{(p) => <Input {...p} type="email" value={invite.email} onChange={(e) => setInvite((s) => ({ ...s, email: e.target.value }))} />}</Field>
          <Field label="Role" error={inviteErrors.role}>{(p) => <Select {...p} value={invite.role} onChange={(e) => setInvite((s) => ({ ...s, role: e.target.value }))} options={(session.role ? assignableRoles(session.role) : []).filter((r) => r !== "TENANT").map((r) => ({ value: r, label: enumLabel(r) }))} />}</Field>
          {!Object.keys(inviteErrors).length && <FormError error={send.error} />}
        </div>
      </Modal>
      <Modal open={Boolean(created)} onClose={() => setCreated(null)} title="Invitation created" footer={<Button onClick={() => setCreated(null)}>Done</Button>}>
        <div className="space-y-3 text-sm">
          <p>Send this link to {created?.invitation.email}. It expires on {formatDate(created?.invitation.expiresAt)}.</p>
          <div className="flex gap-2">
            <input readOnly value={created?.acceptUrl ?? ""} className="h-9 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs" aria-label="Invitation link" onFocus={(e) => e.target.select()} />
            <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => { void navigator.clipboard.writeText(created?.acceptUrl ?? ""); toast.success("Link copied"); }}>Copy</Button>
          </div>
          <Notice tone="warning">Outbound email is not configured, so EstateHub does not send this link automatically.</Notice>
        </div>
      </Modal>
      {editing && <AccessModal member={editing} onClose={() => setEditing(null)} onSaved={() => { toast.success("Access updated"); reload(); }} />}
      <ConfirmDialog open={Boolean(removing)} onClose={() => setRemoving(null)} title="Remove member?" confirmLabel="Remove" onConfirm={async () => { await api.delete(`/organizations/current/members/${removing!.id}`); toast.success("Member removed"); reload(); }}>
        {removing?.user.firstName} {removing?.user.lastName} will lose access to this organization immediately.
      </ConfirmDialog>
    </>
  );
}
