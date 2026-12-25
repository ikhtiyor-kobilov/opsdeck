"use client";

import { Fragment, useState } from "react";
import { Dices, Loader2, UserPlus } from "lucide-react";
import { ActionButton, CheckField, ErrorNote, Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SecretOnce } from "@/components/secret";
import { changedFields } from "@/lib/client";
import type { listTeam } from "@/lib/queries";
import type { RoleKey } from "@/lib/rbac";
import { ACCENTS, cn } from "@/lib/utils";

type Role = { key: RoleKey; label: string };
type Member = Awaited<ReturnType<typeof listTeam>>[number];

/** Passes the password policy by construction and leaves out characters that are easy to misread. */
function makePassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const random = crypto.getRandomValues(new Uint32Array(14));
  return `${Array.from(random, (value) => alphabet[value % alphabet.length]).join("")}hK7`;
}

export function AccentPicker({ value, onChange }: { value: string; onChange: (accent: string) => void }) {
  return (
    <div role="radiogroup" className="flex gap-2">
      {Object.entries(ACCENTS).map(([accent, className]) => (
        <button key={accent} type="button" role="radio" aria-checked={value === accent} aria-label={accent} onClick={() => onChange(accent)} className={cn("size-9 rounded-control", className, value === accent && "outline-3 outline-offset-2 outline-ink")} />
      ))}
    </div>
  );
}

function RoleSelect({ value, onChange, roles, canMakeAdmin, disabled }: { value: RoleKey; onChange: (role: RoleKey) => void; roles: Role[]; canMakeAdmin: boolean; disabled?: boolean }) {
  return (
    <select className="input" disabled={disabled} value={value} onChange={(event) => onChange(event.target.value as RoleKey)}>
      {roles.map((role) => (
        <option key={role.key} value={role.key} disabled={role.key === "admin" && !canMakeAdmin}>
          {role.label}
        </option>
      ))}
    </select>
  );
}

export function NewMember({ roles, canMakeAdmin }: { roles: Role[]; canMakeAdmin: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const empty = { name: "", email: "", role: "operator" as RoleKey, team: "", accent: "" };
  const [form, setForm] = useState(empty);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const close = () => {
    setOpen(false);
    setCreated(null);
  };
  const save = () => {
    const password = makePassword();
    void run("/api/team", { method: "POST", body: { ...form, team: form.team || null, accent: form.accent || undefined, password } }, { then: () => { setCreated({ email: form.email, password }); setForm(empty); } });
  };
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        <UserPlus size={16} /> {t("team.add")}
      </button>
      <Sheet open={open} onClose={close} title={t("team.add")}>
        {created ? (
          <div className="space-y-4 p-5">
            <p className="text-[14px]">{t("team.created", { email: created.email })}</p>
            <SecretOnce label={t("team.tempPassword")} value={created.password} />
            <p className="text-[14px] text-muted">{t("team.tempHint")}</p>
            <button type="button" className="btn btn-primary" onClick={close}>
              {t("common.close")}
            </button>
          </div>
        ) : (
          <SheetForm pending={pending} error={error} submit={t("team.add")} onSubmit={save}>
            <Field label={t("team.fullName")}>
              <input autoFocus required minLength={2} maxLength={80} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
            </Field>
            <Field label={t("login.email")}>
              <input required type="email" className="input" value={form.email} onChange={(event) => set({ email: event.target.value })} />
            </Field>
            <Field label={t("team.role")} hint={t(`team.role.${form.role}`)}>
              <RoleSelect value={form.role} onChange={(role) => set({ role })} roles={roles} canMakeAdmin={canMakeAdmin} />
            </Field>
            <Field label={t("team.team")}>
              <input maxLength={80} className="input" value={form.team} onChange={(event) => set({ team: event.target.value })} />
            </Field>
            <div>
              <p className="label mb-1.5">{t("team.colour")}</p>
              <AccentPicker value={form.accent} onChange={(accent) => set({ accent })} />
            </div>
          </SheetForm>
        )}
      </Sheet>
    </>
  );
}

function MemberForm({ member, roles, isSelf, canMakeAdmin, onDone }: { member: Member; roles: Role[]; isSelf: boolean; canMakeAdmin: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const reset = useAction();
  const [password, setPassword] = useState<string | null>(null);
  const [form, setForm] = useState({ name: member.name, role: member.role as RoleKey, team: member.team ?? "", active: member.active });
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const url = `/api/team/${member.id}`;
  const body = { name: form.name, ...changedFields({ ...form, team: form.team || null }, { ...opened, team: opened.team || null }) };
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() => void run(url, { method: "PATCH", body }, { toast: t("common.saved"), then: onDone })}
      extra={
        isSelf ? null : (
          <ActionButton url={url} method="DELETE" confirm={t("team.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        )
      }
    >
      <p className="text-[14px] text-muted">{member.email}</p>
      <Field label={t("team.fullName")}>
        <input required minLength={2} maxLength={80} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <Field label={t("team.role")} hint={isSelf ? t("team.selfHint") : t(`team.role.${form.role}`)}>
        <RoleSelect disabled={isSelf} value={form.role} onChange={(role) => set({ role })} roles={roles} canMakeAdmin={canMakeAdmin} />
      </Field>
      <Field label={t("team.team")}>
        <input maxLength={80} className="input" value={form.team} onChange={(event) => set({ team: event.target.value })} />
      </Field>
      {isSelf ? null : (
        <>
          <CheckField label={t("team.canSignIn")} hint={t("team.canSignInHint")} checked={form.active} onChange={(active) => set({ active })} />
          <div className="space-y-3 border-t border-line pt-4">
            <p className="label">{t("team.access")}</p>
            {password ? <SecretOnce label={t("team.tempPassword")} value={password} /> : null}
            <div className="flex flex-wrap items-start gap-2">
              <button
                type="button"
                disabled={reset.pending}
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const next = makePassword();
                  void reset.run(url, { method: "PATCH", body: { password: next } }, { then: () => setPassword(next) });
                }}
              >
                {reset.pending ? <Loader2 size={14} className="animate-spin" /> : <Dices size={14} />} {t("team.resetPassword")}
              </button>
              {member.totpEnabled ? (
                <ActionButton url={url} method="PATCH" body={{ resetTotp: true }} confirm={t("team.resetTotpAsk")} toast={t("common.saved")}>
                  {t("team.resetTotp")}
                </ActionButton>
              ) : null}
            </div>
            <ErrorNote>{reset.error}</ErrorNote>
            <p className="text-[13px] text-muted">{t("team.resetHint")}</p>
          </div>
        </>
      )}
    </SheetForm>
  );
}

export function EditMember(props: { member: Member; roles: Role[]; isSelf: boolean; canMakeAdmin: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        {t("common.edit")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={props.member.name}>
        <MemberForm {...props} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

export function RoleMatrix({ roles, permissions, granted, editable }: { roles: Role[]; permissions: { key: string; category: string }[]; granted: Record<string, string[]>; editable: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const categories = [...new Set(permissions.map((permission) => permission.category))];
  return (
    <>
      <ErrorNote className="m-3">{error}</ErrorNote>
      <table data-fold className="table md:min-w-[720px]">
        <thead>
          <tr>
            <th>{t("rbac.permission")}</th>
            {roles.map((role) => (
              <th key={role.key} className={cn("w-32 text-center! max-md:w-auto max-md:whitespace-normal", role.key === "admin" && "extra")}>
                {role.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {categories.map((category) => (
            <Fragment key={category}>
              <tr>
                <td colSpan={roles.length + 1} className="label bg-surface-2/60 py-1.5!">
                  {t(`rbac.cat.${category}`)}
                </td>
              </tr>
              {permissions
                .filter((permission) => permission.category === category)
                .map((permission) => (
                  <tr key={permission.key}>
                    <td>{t(`perm.${permission.key}`)}</td>
                    {roles.map((role) => {
                      const has = granted[role.key]?.includes(permission.key) ?? false;
                      return (
                        <td key={role.key} className={cn("text-center", role.key === "admin" && "extra")}>
                          <input
                            type="checkbox"
                            className="size-[18px]"
                            checked={has}
                            disabled={!editable || pending || role.key === "admin"}
                            aria-label={`${role.label}: ${t(`perm.${permission.key}`)}`}
                            onChange={() => void run("/api/roles", { method: "PATCH", body: { roleKey: role.key, permissionKey: permission.key, granted: !has } })}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </>
  );
}
