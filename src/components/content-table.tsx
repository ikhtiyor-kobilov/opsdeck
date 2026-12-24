"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Lock, Trash2 } from "lucide-react";
import { ErrorNote, useAction, useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Time } from "@/components/time";
import type { ContentKind, ContentRow } from "@/lib/content-admin";

/** Every record of one kind, with the actions that work on many at once. */
export function ContentTable({ kind, rows, linked, members }: { kind: ContentKind; rows: ContentRow[]; linked: boolean; members: { id: number; name: string }[] | null }) {
  const { t } = useI18n();
  const toast = useToast();
  const { run, pending, error } = useAction();
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [asking, setAsking] = useState(false);
  // Rows that are gone after a refresh must not stay selected.
  const chosen = rows.filter((row) => picked.has(row.id)).map((row) => row.id);
  const pick = (ids: number[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    setPicked(next);
    setAsking(false);
  };
  const done = () => {
    setPicked(new Set());
    setAsking(false);
  };
  const url = "/api/admin/content";
  const change = (body: Record<string, unknown>) => void run<{ changed: number }>(url, { method: "PATCH", body: { kind, ids: chosen, ...body } }, { then: ({ changed }) => { toast(t("adm.changed", { count: changed })); done(); } });

  return (
    <>
      <div className="flex min-h-[58px] flex-wrap items-center gap-2 border-b border-line px-4 py-2.5" aria-live="polite">
        <span className="mr-auto text-[14px] text-muted">{chosen.length > 0 ? t("adm.selected", { count: chosen.length }) : t("adm.selectHint")}</span>
        {chosen.length > 0 ? (
          <>
            {members ? (
              <>
                <select className="input w-auto" aria-label={t("adm.newOwner")} disabled={pending} value="" onChange={(event) => change({ ownerId: Number(event.target.value) })}>
                  <option value="">{t("adm.newOwner")}</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => change({ visibility: "team" })}>
                  {t("note.share")}
                </button>
              </>
            ) : null}
            <button
              type="button"
              className={asking ? "btn btn-danger btn-sm" : "btn btn-ghost btn-sm"}
              disabled={pending}
              onClick={() => (asking ? void run<{ deleted: number }>(url, { method: "DELETE", body: { kind, ids: chosen } }, { then: ({ deleted }) => { toast(t("adm.deleted", { count: deleted })); done(); } }) : setAsking(true))}
            >
              {pending ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} {t(asking ? "adm.deleteAsk" : "common.delete", { count: chosen.length })}
            </button>
          </>
        ) : null}
      </div>
      <ErrorNote className="m-3">{error}</ErrorNote>
      <table data-fold className="table md:min-w-[760px]">
        <thead>
          <tr>
            <th className="w-10">
              <input type="checkbox" className="size-[18px]" aria-label={t("adm.selectAll")} checked={chosen.length === rows.length && rows.length > 0} onChange={(event) => pick(rows.map((row) => row.id), event.target.checked)} />
            </th>
            <th>{t("rb.field.title")}</th>
            <th className="extra">{t("adm.owner")}</th>
            <th className="extra">{t("adm.changedAt")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <input type="checkbox" className="size-[18px]" aria-label={row.title ?? t("vis.private")} checked={picked.has(row.id)} onChange={(event) => pick([row.id], event.target.checked)} />
              </td>
              <td>
                {row.title === null ? (
                  <span className="flex items-center gap-2 text-muted">
                    <Lock size={14} /> {t("adm.privateRecord")}
                  </span>
                ) : (
                  <>
                    {row.href && linked ? (
                      <Link href={row.href} prefetch={false} className="link text-[15px] font-medium">
                        {row.title || t("note.untitled")}
                      </Link>
                    ) : (
                      <span className="text-[15px] font-medium">{row.title || t("note.untitled")}</span>
                    )}
                    {row.detail ? <span className="block text-[13px] text-muted">{row.detail}</span> : null}
                  </>
                )}
              </td>
              <td className="extra">{row.owner}</td>
              <td className="extra whitespace-nowrap">
                <Time value={row.changed} style="relative" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
