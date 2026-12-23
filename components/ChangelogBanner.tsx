"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

const CHANGELOG_VERSION = "2026-12-phone-reminders";
const STORAGE_KEY = `hockey-pool-changelog-dismissed:${CHANGELOG_VERSION}`;

export default function ChangelogBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const dismissed = localStorage.getItem(STORAGE_KEY) === "1";
    setVisible(!dismissed);
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="mb-4 rounded-xl border border-primary/30 bg-primary/10 p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">What&apos;s New</p>
          <p className="text-xs text-muted-foreground">
            Optional phone texts are now available from the pick sheet.
          </p>
        </div>
        <button
          onClick={dismiss}
          aria-label="Dismiss changelog"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <ul className="space-y-1 text-sm text-foreground/90">
        <li>- Sign up for a text if you still need to pick.</li>
        <li>- Saturday and Sunday morning texts show your result and place.</li>
        <li>- Monday morning texts name the weekend winner.</li>
        <li>- Standings still show last weekend until this week locks.</li>
      </ul>
    </div>
  );
}
