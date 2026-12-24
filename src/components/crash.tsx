"use client";

import { useEffect, useState } from "react";
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/lib/dictionaries";

/** Shown instead of a page that threw. It stands outside every provider, so it reads the language from the document. */
export function Crash({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  useEffect(() => {
    console.error(error);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the document only exists in the browser
    if (isLocale(document.documentElement.lang)) setLocale(document.documentElement.lang);
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-xl flex-col items-start justify-center gap-4 px-5 py-12">
      <h1 className="text-[clamp(20px,3vw,27px)]">{translate(locale, "err.crash")}</h1>
      <p className="text-[15px] text-muted">{translate(locale, "err.crashHint")}</p>
      {error.digest ? (
        <p className="text-[14px] text-muted">
          {translate(locale, "err.crashCode")} <code className="font-mono text-ink">{error.digest}</code>
        </p>
      ) : null}
      <button type="button" onClick={reset} className="btn btn-primary">
        {translate(locale, "err.retry")}
      </button>
    </div>
  );
}
