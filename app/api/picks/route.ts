import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { getServiceSupabase } from "@/lib/supabase";
import { getCurrentWeekendDates, isWeekendLocked } from "@/lib/dates";
import { attachLiveScores } from "@/lib/scores";
import { Pick } from "@/lib/types";

export const dynamic = "force-dynamic";

function redactPick(pick: Pick): Pick {
  return {
    ...pick,
    picked_team: "",
    is_correct: null,
  };
}

// GET /api/picks?player_id=xxx or GET /api/picks (all picks for current weekend)
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const playerId = searchParams.get("player_id");
  const weekId = searchParams.get("week_id");
  const service = getServiceSupabase();

  let week: {
    id: string;
    lock_time: string | null;
    start_date?: string;
    end_date?: string;
  } | null = null;

  if (weekId) {
    const { data } = await service
      .from("weeks")
      .select("*")
      .eq("id", weekId)
      .maybeSingle();
    week = data;
  } else {
    const { friday, sunday } = getCurrentWeekendDates();

    const { data } = await service
      .from("weeks")
      .select("*")
      .eq("start_date", friday)
      .eq("end_date", sunday)
      .single();
    week = data;
  }

  if (!week) {
    return NextResponse.json({
      picks: [],
      games: [],
      revealed: false,
      submitted_player_ids: [],
      missing_players: [],
    });
  }

  const { data: games } = await service
    .from("games")
    .select("*")
    .eq("week_id", week.id)
    .order("game_date", { ascending: true })
    .order("game_time", { ascending: true });

  const gameRows = games || [];
  const gameIds = gameRows.map((g) => g.id);
  const revealed = isWeekendLocked(week.lock_time);

  let picksQuery = service
    .from("picks")
    .select("*, game:games(*)")
    .in("game_id", gameIds.length > 0 ? gameIds : ["00000000-0000-0000-0000-000000000000"]);

  if (playerId) {
    picksQuery = picksQuery.eq("player_id", playerId);
  }

  const { data: picks } = gameIds.length > 0 ? await picksQuery : { data: [] };
  const rawPicks = (picks || []) as Pick[];

  const { data: submissionRows } =
    gameIds.length > 0
      ? await service.from("picks").select("player_id").in("game_id", gameIds)
      : { data: [] };
  const submittedIds = Array.from(
    new Set((submissionRows || []).map((row) => row.player_id))
  );

  const { data: players } = await supabase
    .from("players")
    .select("id,name,is_active")
    .eq("is_active", true)
    .order("name", { ascending: true });

  const missing_players = (players || [])
    .filter((player) => !submittedIds.includes(player.id))
    .map((player) => ({ id: player.id, name: player.name }));

  const visiblePicks =
    revealed || playerId
      ? rawPicks
      : rawPicks.map((pick) => redactPick(pick));

  const scoredGames = await attachLiveScores(gameRows);

  return NextResponse.json({
    picks: visiblePicks,
    games: scoredGames,
    week,
    revealed,
    submitted_player_ids: submittedIds,
    missing_players: revealed ? [] : missing_players,
  });
}

// POST /api/picks - Submit picks for a player
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { player_id, picks } = body as {
      player_id: string;
      picks: { game_id: string; picked_team: string }[];
    };

    if (!player_id || !picks || !Array.isArray(picks)) {
      return NextResponse.json(
        { error: "player_id and picks array are required" },
        { status: 400 }
      );
    }

    const { friday, sunday } = getCurrentWeekendDates();
    const serviceSupabase = getServiceSupabase();

    const { data: week } = await serviceSupabase
      .from("weeks")
      .select("*")
      .eq("start_date", friday)
      .eq("end_date", sunday)
      .single();

    if (!week) {
      return NextResponse.json(
        { error: "No active weekend found. Sync games first." },
        { status: 400 }
      );
    }

    if (week?.lock_time && new Date() >= new Date(week.lock_time)) {
      return NextResponse.json(
        { error: "Picks are locked! The first game has already started." },
        { status: 403 }
      );
    }

    const { data: games } = await serviceSupabase
      .from("games")
      .select("id")
      .eq("week_id", week.id);

    const gameIds = (games || []).map((g) => g.id);
    const validGameIds = new Set(gameIds);

    if (gameIds.length === 0) {
      return NextResponse.json(
        { error: "No games found for this weekend." },
        { status: 400 }
      );
    }

    const hasInvalidGame = picks.some((p) => !validGameIds.has(p.game_id));
    if (hasInvalidGame) {
      return NextResponse.json(
        { error: "One or more picks are for invalid games." },
        { status: 400 }
      );
    }

    const pickedGameIds = new Set(picks.map((p) => p.game_id));
    const missingPick = gameIds.some((id) => !pickedGameIds.has(id));
    if (missingPick || pickedGameIds.size !== gameIds.length) {
      return NextResponse.json(
        { error: "You must pick a winner for every game." },
        { status: 400 }
      );
    }

    const { count: existingCount } = await serviceSupabase
      .from("picks")
      .select("*", { count: "exact", head: true })
      .eq("player_id", player_id)
      .in("game_id", gameIds);

    if ((existingCount || 0) > 0) {
      return NextResponse.json(
        { error: "Picks already submitted. Updates are not allowed." },
        { status: 409 }
      );
    }

    const insertData = picks.map((p) => ({
      player_id,
      game_id: p.game_id,
      picked_team: p.picked_team,
    }));

    const { error } = await serviceSupabase.from("picks").insert(insertData);

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "Picks already submitted. Updates are not allowed." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: `Failed to save picks: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, saved: picks.length });
  } catch (error) {
    return NextResponse.json(
      { error: "Invalid request", details: String(error) },
      { status: 400 }
    );
  }
}
