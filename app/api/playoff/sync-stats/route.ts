import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase";
import {
  extractPlayoffFantasyValue,
  fetchPlayerLanding,
} from "@/lib/nhl-playoff";
import { isCronOrAdminRequest } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

function isAuthorized(request: NextRequest): boolean {
  return isCronOrAdminRequest(request);
}

export async function GET(request: NextRequest) {
  return POST(request);
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const gate = getServiceSupabase();
  const { data: settings } = await gate
    .from("playoff_settings")
    .select("ui_enabled, picks_lock_at")
    .limit(1)
    .maybeSingle();

  const locked =
    !!settings?.picks_lock_at &&
    new Date() >= new Date(settings.picks_lock_at);
  if (!settings?.ui_enabled || !locked) {
    return NextResponse.json({
      success: true,
      skipped: true,
      reason: "Playoff stats sync waits until the playoff UI is on and picks are locked.",
    });
  }

  const supabase = getServiceSupabase();

  const { data: rows } = await supabase
    .from("playoff_picks")
    .select("nhl_player_id, is_goalie");

  const uniq = new Map<number, boolean>();
  for (const r of rows || []) {
    uniq.set(r.nhl_player_id, r.is_goalie);
  }

  const stats = new Map<number, number>();
  for (const [nhlId, isGoalie] of Array.from(uniq.entries())) {
    try {
      const landing = await fetchPlayerLanding(nhlId);
      stats.set(nhlId, extractPlayoffFantasyValue(landing, isGoalie));
    } catch {
      stats.set(nhlId, 0);
    }
    await new Promise((r) => setTimeout(r, 20));
  }

  let updated = 0;
  for (const [nhlId, value] of Array.from(stats.entries())) {
    const { error } = await supabase
      .from("playoff_picks")
      .update({ stat_value: value })
      .eq("nhl_player_id", nhlId);
    if (!error) updated++;
  }

  return NextResponse.json({ success: true, players_updated: stats.size, rows_touched: updated });
}
