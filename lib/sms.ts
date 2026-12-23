import { getServiceSupabase } from "@/lib/supabase";
import { formatLockTime } from "@/lib/dates";
import { phoneLast4, toNorthAmericanTenDigit } from "@/lib/phone";

export type SmsKind = "reminder" | "saturday" | "sunday" | "monday";

export interface PreparedSms {
  player_id: string;
  player_name: string;
  phone_last4: string;
  kind: SmsKind;
  week_id: string;
  body: string;
}

type Standing = {
  player_id: string;
  player_name: string;
  correct: number;
  total: number;
  place: number;
};

function ordinal(place: number): string {
  const mod100 = place % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${place}th`;
  if (place % 10 === 1) return `${place}st`;
  if (place % 10 === 2) return `${place}nd`;
  if (place % 10 === 3) return `${place}rd`;
  return `${place}th`;
}

export async function loadWeekStandings(weekId: string): Promise<{
  standings: Standing[];
  finalGames: number;
  totalGames: number;
  lockTime: string | null;
}> {
  const supabase = getServiceSupabase();
  const { data: week } = await supabase
    .from("weeks")
    .select("id,lock_time")
    .eq("id", weekId)
    .maybeSingle();
  const { data: games } = await supabase
    .from("games")
    .select("id,status")
    .eq("week_id", weekId);
  const gameIds = (games || []).map((game) => game.id);
  const finalGames = (games || []).filter((game) => game.status === "final").length;
  const { data: picks } =
    gameIds.length > 0
      ? await supabase
          .from("picks")
          .select("player_id,is_correct")
          .in("game_id", gameIds)
      : { data: [] };
  const { data: players } = await supabase.from("players").select("id,name");
  const nameById = new Map((players || []).map((player) => [player.id, player.name]));

  const byPlayer = new Map<string, { correct: number; total: number }>();
  for (const pick of picks || []) {
    const row = byPlayer.get(pick.player_id) || { correct: 0, total: 0 };
    row.total += 1;
    if (pick.is_correct === true) row.correct += 1;
    byPlayer.set(pick.player_id, row);
  }

  const standings = Array.from(byPlayer.entries())
    .map(([player_id, row]) => ({
      player_id,
      player_name: nameById.get(player_id) || "Player",
      correct: row.correct,
      total: row.total,
      place: 0,
    }))
    .sort((a, b) => b.correct - a.correct || a.player_name.localeCompare(b.player_name));

  let place = 0;
  let lastCorrect: number | null = null;
  standings.forEach((row, index) => {
    if (lastCorrect === null || row.correct !== lastCorrect) {
      place = index + 1;
      lastCorrect = row.correct;
    }
    row.place = place;
  });

  return {
    standings,
    finalGames,
    totalGames: gameIds.length,
    lockTime: week?.lock_time || null,
  };
}

function resultLine(row: Standing, finalGames: number, totalGames: number): string {
  const progress =
    finalGames === totalGames
      ? `${row.correct} correct`
      : `${row.correct} correct so far`;
  return `${row.player_name}: ${progress}, ${ordinal(row.place)} place. ${finalGames} of ${totalGames} games are final.`;
}

export async function prepareWeekendMessages(
  weekId: string,
  kind: SmsKind
): Promise<PreparedSms[]> {
  const supabase = getServiceSupabase();
  const { data: subscriptions } = await supabase
    .from("sms_subscriptions")
    .select("player_id,phone_e164,remind_to_pick,weekend_updates");
  const { data: players } = await supabase
    .from("players")
    .select("id,name,is_active");
  const playerById = new Map((players || []).map((player) => [player.id, player]));
  const week = await loadWeekStandings(weekId);
  const standingById = new Map(week.standings.map((row) => [row.player_id, row]));

  const { data: games } = await supabase.from("games").select("id").eq("week_id", weekId);
  const gameIds = (games || []).map((game) => game.id);
  const { data: submissionRows } =
    gameIds.length > 0
      ? await supabase.from("picks").select("player_id").in("game_id", gameIds)
      : { data: [] };
  const submitted = new Set((submissionRows || []).map((row) => row.player_id));

  const messages: PreparedSms[] = [];
  for (const subscription of subscriptions || []) {
    const player = playerById.get(subscription.player_id);
    if (!player?.is_active) continue;

    let body = "";
    if (kind === "reminder") {
      if (!subscription.remind_to_pick || submitted.has(player.id)) continue;
      body = `Hockey pool: picks lock ${formatLockTime(week.lockTime)}. You still need to submit.`;
    } else {
      if (!subscription.weekend_updates) continue;
      const standing = standingById.get(player.id);
      if (kind === "monday") {
        const winners = week.standings.filter((row) => row.place === 1);
        const winnerText =
          winners.length === 0
            ? "No winner yet."
            : winners.length === 1
              ? `${winners[0].player_name} won with ${winners[0].correct} correct.`
              : `${winners.map((row) => row.player_name).join(" and ")} tied with ${winners[0].correct} correct.`;
        body = standing
          ? `Hockey pool Monday: ${winnerText} You finished ${standing.correct} correct, ${ordinal(standing.place)} place.`
          : `Hockey pool Monday: ${winnerText}`;
      } else if (!standing) {
        body = `Hockey pool ${kind === "saturday" ? "Saturday" : "Sunday"}: you have no picks scored yet.`;
      } else if (week.finalGames === 0) {
        body = `Hockey pool ${kind === "saturday" ? "Saturday" : "Sunday"}: no games are final yet. Picks lock ${formatLockTime(week.lockTime)}.`;
      } else {
        const day = kind === "saturday" ? "Saturday" : "Sunday";
        body = `Hockey pool ${day}: ${resultLine(standing, week.finalGames, week.totalGames)}`;
      }
    }

    messages.push({
      player_id: player.id,
      player_name: player.name,
      phone_last4: phoneLast4(subscription.phone_e164),
      kind,
      week_id: weekId,
      body,
    });
  }

  return messages;
}

export function smsConfigured(): boolean {
  return !!process.env.PRIMAL_CONNECT_TOKEN;
}

export interface SmsSendResult {
  url: string;
  from: string;
  to_last4: string;
  text: string;
  accepted: boolean;
  provider_status?: number;
  provider_message?: string;
}

export async function sendSms(to: string, body: string): Promise<SmsSendResult> {
  const token = process.env.PRIMAL_CONNECT_TOKEN;
  const from = process.env.PRIMAL_CONNECT_FROM || "4165483344";
  const destination = toNorthAmericanTenDigit(to);
  const request: SmsSendResult = {
    url: "https://app.primalconnect.com/api/sms",
    from,
    to_last4: destination ? destination.slice(-4) : phoneLast4(to),
    text: body,
    accepted: false,
  };
  if (!token) {
    return { ...request, provider_message: "SMS is not configured" };
  }
  if (!destination) {
    return {
      ...request,
      provider_message: "Phone number must be a Canadian or US mobile number",
    };
  }

  const response = await fetch(request.url, {
    method: "POST",
    headers: {
      token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: destination,
      text: body,
    }),
  });
  const result = (await response.json()) as { status?: number; message?: string };
  return {
    ...request,
    accepted: result.status === 200,
    provider_status: result.status,
    provider_message: result.message,
  };
}
