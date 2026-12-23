import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase";
import { getCurrentWeekendDates, isWeekendLocked } from "@/lib/dates";
import { LeaderboardEntry } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function jsonNoStore(payload: unknown) {
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

type PickRow = {
  player_id: string;
  is_correct: boolean | null;
  game_id: string;
};

type GameRow = {
  id: string;
  week_id: string;
  game_time: string;
  status: string;
};

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "weekend";
  const requestedWeekId = searchParams.get("week_id");
  const supabase = getServiceSupabase();

  const { data: players } = await supabase.from("players").select("id,name,is_active");

  if (!players) {
    return jsonNoStore({ leaderboard: [] });
  }

  if (mode === "alltime") {
    const { data: picks } = await supabase
      .from("picks")
      .select("player_id,is_correct,game_id");
    const { data: games } = await supabase
      .from("games")
      .select("id,week_id,game_time,status");

    const gameById = new Map((games || []).map((game: GameRow) => [game.id, game]));
    const leaderboard: LeaderboardEntry[] = [];

    for (const player of players) {
      const playerPicks = ((picks || []) as PickRow[]).filter(
        (pick) => pick.player_id === player.id
      );
      if (playerPicks.length === 0) continue;

      const correct = playerPicks.filter((pick) => pick.is_correct === true).length;
      const total = playerPicks.length;
      const weeks = new Set<string>();
      const decided = playerPicks
        .map((pick) => {
          const game = gameById.get(pick.game_id);
          return game
            ? { ...pick, game_time: game.game_time, week_id: game.week_id, status: game.status }
            : null;
        })
        .filter((row): row is NonNullable<typeof row> => !!row)
        .sort((a, b) => b.game_time.localeCompare(a.game_time));

      for (const row of decided) weeks.add(row.week_id);

      let streak = 0;
      for (const row of decided) {
        if (row.status !== "final" || row.is_correct !== true) {
          if (row.status === "final") break;
          continue;
        }
        streak += 1;
      }

      leaderboard.push({
        player_id: player.id,
        player_name: player.name,
        correct,
        total,
        win_pct: total === 0 ? 0 : Math.round((correct / total) * 1000) / 10,
        weeks_played: weeks.size,
        streak,
      });
    }

    leaderboard.sort((a, b) => {
      const pctDiff = (b.win_pct || 0) - (a.win_pct || 0);
      if (pctDiff !== 0) return pctDiff;
      return b.correct - a.correct;
    });
    return jsonNoStore({ leaderboard, weeks: [] });
  }

  const { friday, sunday } = getCurrentWeekendDates();
  const { data: weeks } = await supabase
    .from("weeks")
    .select("id,start_date,end_date,lock_time")
    .order("start_date", { ascending: false });

  const { data: gameWeekRows } = await supabase.from("games").select("week_id");
  const weeksWithGames = new Set((gameWeekRows || []).map((row) => row.week_id));
  const availableWeeks = (weeks || [])
    .filter((week) => weeksWithGames.has(week.id))
    .map((week) => ({
      id: week.id,
      start_date: week.start_date,
      end_date: week.end_date,
    }));

  if (availableWeeks.length === 0) {
    return jsonNoStore({ leaderboard: [], weeks: [], total_games: 0 });
  }

  let targetWeekId = requestedWeekId || null;
  if (targetWeekId && !availableWeeks.some((week) => week.id === targetWeekId)) {
    targetWeekId = null;
  }

  const currentWeek = (weeks || []).find(
    (week) => week.start_date === friday && week.end_date === sunday
  );

  let viewingPrevious = false;
  if (!targetWeekId) {
    const currentHasGames = currentWeek ? weeksWithGames.has(currentWeek.id) : false;
    const currentLocked = isWeekendLocked(currentWeek?.lock_time || null);

    let currentHasPicks = false;
    if (currentWeek && currentHasGames) {
      const { data: currentGames } = await supabase
        .from("games")
        .select("id")
        .eq("week_id", currentWeek.id);
      const currentGameIds = (currentGames || []).map((game) => game.id);
      if (currentGameIds.length > 0) {
        const { count } = await supabase
          .from("picks")
          .select("*", { count: "exact", head: true })
          .in("game_id", currentGameIds);
        currentHasPicks = (count || 0) > 0;
      }
    }

    if (currentWeek && currentHasGames && (currentLocked || currentHasPicks)) {
      targetWeekId = currentWeek.id;
    } else {
      const previous = availableWeeks.find((week) => week.id !== currentWeek?.id);
      targetWeekId = previous?.id || currentWeek?.id || availableWeeks[0].id;
      viewingPrevious = !!previous && previous.id !== currentWeek?.id;
    }
  }

  if (!targetWeekId) {
    return jsonNoStore({
      leaderboard: [],
      weeks: availableWeeks,
      total_games: 0,
    });
  }

  const { data: games } = await supabase
    .from("games")
    .select("id")
    .eq("week_id", targetWeekId);

  const gameIds = (games || []).map((g) => g.id);

  if (gameIds.length === 0) {
    return jsonNoStore({
      leaderboard: [],
      weeks: availableWeeks,
      selected_week_id: targetWeekId,
      total_games: 0,
      viewing_previous: viewingPrevious,
      current_week_id: currentWeek?.id || null,
    });
  }

  const { data: weekPicks } = await supabase
    .from("picks")
    .select("player_id,is_correct,game_id")
    .in("game_id", gameIds);

  const leaderboard: LeaderboardEntry[] = [];
  for (const player of players) {
    const playerPicks = ((weekPicks || []) as PickRow[]).filter(
      (pick) => pick.player_id === player.id
    );
    const correct = playerPicks.filter((pick) => pick.is_correct === true).length;
    const total = playerPicks.length;
    if (total > 0) {
      leaderboard.push({
        player_id: player.id,
        player_name: player.name,
        correct,
        total,
      });
    }
  }

  leaderboard.sort((a, b) => b.correct - a.correct);
  return jsonNoStore({
    leaderboard,
    weeks: availableWeeks,
    selected_week_id: targetWeekId,
    total_games: gameIds.length,
    viewing_previous: viewingPrevious,
    current_week_id: currentWeek?.id || null,
  });
}
