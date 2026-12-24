"use client";

import { Fragment, useState } from "react";
import { ErrorNote, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SectionIcon } from "@/components/section-icon";
import { SECTION_GROUPS, SECTION_KEYS, SECTION_ROLES, type SectionAccess, type SectionGroup, type SectionKey } from "@/lib/sections";
import { cn } from "@/lib/utils";

function Switch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onChange} className="switch" />;
}

/** One switch per section, one box per role. Every click is saved at once; nothing is ever deleted here. */
export function SectionMatrix({ access }: { access: SectionAccess }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [state, setState] = useState(access);
  const [seen, setSeen] = useState(access);
  // After saving, the page is refreshed and the server's word is final.
  if (seen !== access) {
    setSeen(access);
    setState(access);
  }
  const save = (patch: Partial<SectionAccess>) => {
    const before = state;
    setState({ ...state, ...patch });
    void run("/api/settings", { method: "PATCH", body: { sections: patch } }, {}).then((ok) => {
      if (!ok) setState(before);
    });
  };
  const only = (groups: SectionGroup[]) => {
    const chosen = groups.flatMap((group) => [...SECTION_GROUPS[group]]) as SectionKey[];
    save(Object.fromEntries(SECTION_KEYS.map((key) => [key, chosen.includes(key) ? (state[key].length > 0 ? state[key] : [...SECTION_ROLES]) : []])) as unknown as SectionAccess);
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="mr-1 text-[14px] text-muted">{t("adm.preset")}</span>
        <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => only(["work", "knowledge", "operations"])}>
          {t("adm.preset.all")}
        </button>
        <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => only(["work", "knowledge"])}>
          {t("adm.preset.desk")}
        </button>
      </div>
      <ErrorNote className="m-3">{error}</ErrorNote>
      <table className="table section-matrix">
        <thead>
          <tr>
            <th>{t("adm.section")}</th>
            <th className="w-20 text-center!">{t("adm.on")}</th>
            {SECTION_ROLES.map((role) => (
              <th key={role} className="w-32 text-center!">
                {t(`role.${role}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(Object.keys(SECTION_GROUPS) as SectionGroup[]).map((group) => (
            <Fragment key={group}>
              <tr>
                <td colSpan={SECTION_ROLES.length + 2} className="label bg-surface-2/60 py-1.5!">
                  {t(`nav.${group}`)}
                </td>
              </tr>
              {SECTION_GROUPS[group].map((key: SectionKey) => {
                const roles = state[key];
                const on = roles.length > 0;
                return (
                  <tr key={key}>
                    <td>
                      <span className={cn("flex items-start gap-3", !on && "text-muted")}>
                        <SectionIcon section={key} size={19} />
                        <span>
                          <span className="block text-[15px] font-medium">{t(`nav.${key}`)}</span>
                          <span className="block text-[13px] text-muted">{t(`sec.${key}`)}</span>
                        </span>
                      </span>
                    </td>
                    <td className="text-center">
                      <Switch checked={on} disabled={pending} label={t(`nav.${key}`)} onChange={() => save({ [key]: on ? [] : [...SECTION_ROLES] })} />
                    </td>
                    {SECTION_ROLES.map((role) => (
                      <td key={role} className="text-center" data-role={t(`role.${role}`)}>
                        <input
                          type="checkbox"
                          className="size-[18px]"
                          checked={roles.includes(role)}
                          disabled={pending}
                          aria-label={`${t(`nav.${key}`)}: ${t(`role.${role}`)}`}
                          onChange={() => save({ [key]: roles.includes(role) ? roles.filter((value) => value !== role) : [...roles, role] })}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
