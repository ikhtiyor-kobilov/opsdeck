"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function AutoRefresh({
  intervalSeconds = 30,
  label = "auto-refresh",
}: {
  intervalSeconds?: number;
  label?: string;
}) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(intervalSeconds);

  useEffect(() => {
    const id = setInterval(() => {
      setSeconds((current) => {
        if (current <= 1) {
          router.refresh();
          return intervalSeconds;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [intervalSeconds, router]);

  return (
    <span className="label flex items-center gap-2">
      <RefreshCw size={12} className={cn("text-accent", seconds <= 3 && "animate-spin")} />
      {label} in {seconds}s
    </span>
  );
}
