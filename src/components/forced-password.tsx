"use client";

import { useI18n } from "@/components/i18n-provider";
import { Brand } from "@/components/logo";
import { PasswordForm } from "@/components/password-form";
import { ToastProvider } from "@/components/form";
import { Panel, PanelHeader } from "@/components/ui";

export function ForcedPassword({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <ToastProvider>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-12">
        <Brand size={30} />
        <Panel as="section">
          <PanelHeader title={t("pw.forcedTitle", { name })} subtitle={t("pw.forcedHint")} />
          <PasswordForm onDone={() => window.location.assign("/")} />
        </Panel>
      </main>
    </ToastProvider>
  );
}
