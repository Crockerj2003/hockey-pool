"use client";

import { useEffect, useState } from "react";

export default function PhoneReminders({ playerId }: { playerId: string }) {
  const [phone, setPhone] = useState("");
  const [remindToPick, setRemindToPick] = useState(true);
  const [weekendUpdates, setWeekendUpdates] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [last4, setLast4] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!playerId) return;
    fetch(`/api/sms?player_id=${playerId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        setSubscribed(!!data.subscribed);
        setLast4(data.phone_last4 || "");
        if (typeof data.remind_to_pick === "boolean") {
          setRemindToPick(data.remind_to_pick);
        }
        if (typeof data.weekend_updates === "boolean") {
          setWeekendUpdates(data.weekend_updates);
        }
      })
      .catch(() => setSubscribed(false));
  }, [playerId]);

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_id: playerId,
          phone,
          remind_to_pick: remindToPick,
          weekend_updates: weekendUpdates,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error || "Could not save phone signup");
        return;
      }
      setSubscribed(true);
      setLast4(data.phone_last4 || "");
      setPhone("");
      setStatus("You are signed up for texts.");
    } catch {
      setStatus("Could not save phone signup");
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await fetch(`/api/sms?player_id=${playerId}`, { method: "DELETE" });
      setSubscribed(false);
      setLast4("");
      setStatus("Texts are turned off.");
    } catch {
      setStatus("Could not turn texts off");
    } finally {
      setBusy(false);
    }
  };

  if (!playerId) return null;

  return (
    <div className="mb-4 rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-semibold">Phone reminders and updates</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Optional. Get a text if you still need to pick, plus Saturday and Sunday
        morning results and Monday&apos;s winner.
      </p>

      {subscribed && (
        <p className="mt-3 text-sm text-green-400">
          Signed up on a number ending in {last4}.
        </p>
      )}

      <label className="mt-3 block text-xs text-muted-foreground">
        Phone number
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="902-555-0148"
          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:ring-2 focus:ring-primary"
        />
      </label>

      <label className="mt-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={remindToPick}
          onChange={(e) => setRemindToPick(e.target.checked)}
        />
        Remind me if I still need to pick
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={weekendUpdates}
          onChange={(e) => setWeekendUpdates(e.target.checked)}
        />
        Send Saturday, Sunday, and Monday updates
      </label>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={save}
          disabled={busy || !phone.trim()}
          className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {subscribed ? "Update signup" : "Sign up for texts"}
        </button>
        {subscribed && (
          <button
            type="button"
            onClick={stop}
            disabled={busy}
            className="rounded-lg border border-border px-3 py-2.5 text-sm"
          >
            Stop texts
          </button>
        )}
      </div>
      {status && <p className="mt-2 text-xs text-muted-foreground">{status}</p>}
    </div>
  );
}
