import Link from "next/link";
import type { Translator } from "@/lib/i18n";
import { alertText, sourceName, type ServiceTile } from "@/lib/ops/service-board";

/** One tile per service. A tile with an unacknowledged alert keeps pulsing until somebody takes it. */
export function ServiceBoard({ tiles, locale, t }: { tiles: ServiceTile[]; locale: string; t: Translator }) {
  return (
    <ul className="service-board">
      {tiles.map((tile) => (
        <li key={tile.key}>
          <Link href={tile.href} className="service-tile" data-lamp={tile.lamp}>
            <span className="flex items-center gap-2.5 text-[14px] font-semibold leading-tight">
              <span className="beacon" data-live={tile.flash} />
              <span className="line-clamp-2 min-w-0 flex-1">{tile.serviceStatus === null ? t("al.sourceWindow", { source: sourceName(tile.title, t) }) : tile.title}</span>
              {tile.count > 1 ? <span className="figure text-[12px]">{tile.count}</span> : null}
            </span>
            <span className="state line-clamp-2 text-[13px] leading-snug">{tile.message ? alertText(tile.message, tile.source!, locale, t) : t(`svc.${tile.serviceStatus ?? "operational"}`)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
