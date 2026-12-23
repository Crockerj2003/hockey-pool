"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

interface MissingPicksProps {
  names: string[];
  lockLabel: string;
  siteUrl?: string;
}

export default function MissingPicks({
  names,
  lockLabel,
  siteUrl,
}: MissingPicksProps) {
  const [copied, setCopied] = useState(false);

  if (names.length === 0) return null;

  const reminder = [
    `Hockey pool: picks lock ${lockLabel}.`,
    `Still need picks from: ${names.join(", ")}.`,
    siteUrl || (typeof window !== "undefined" ? window.location.origin : ""),
  ]
    .filter(Boolean)
    .join(" ");

  const copyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminder);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mb-4 rounded-xl border border-border bg-card p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Still need to pick</p>
          <p className="text-xs text-muted-foreground">
            {names.length} {names.length === 1 ? "player has" : "players have"}{" "}
            not submitted yet. Picks lock {lockLabel}.
          </p>
        </div>
        <button
          type="button"
          onClick={copyReminder}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-secondary/60"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy reminder"}
        </button>
      </div>
      <p className="text-sm text-foreground/90">{names.join(" · ")}</p>
    </div>
  );
}
