import { getServiceSupabase } from "@/lib/supabase";
import { formatLockTime } from "@/lib/dates";
import { phoneLast4 } from "@/lib/phone";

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
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  );
}

export interface SmsSendResult {
  url: string;
  from: string;
  to_last4: string;
  text: string;
  accepted: boolean;
  provider_status?: number;
  provider_sid?: string;
  provider_message?: string;
}

const TWILIO_MESSAGES_URL =
  "https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json";

export async function sendSms(to: string, body: string): Promise<SmsSendResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER || "";
  const request: SmsSendResult = {
    url: TWILIO_MESSAGES_URL,
    from,
    to_last4: phoneLast4(to),
    text: body,
    accepted: false,
  };
  if (!sid || !token || !from) {
    return { ...request, provider_message: "SMS is not configured" };
  }

  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: to, From: from, Body: body }),
      }
    );
    const result = (await response.json()) as {
      sid?: string;
      status?: string;
      message?: string;
      error_message?: string;
    };
    const accepted = response.ok && !!result.sid;
    return {
      ...request,
      accepted,
      provider_status: response.status,
      provider_sid: result.sid,
      provider_message: accepted
        ? result.status || "accepted"
        : result.message || result.error_message || `Twilio send failed (${response.status})`,
    };
  } catch (error) {
    return {
      ...request,
      provider_message: error instanceof Error ? error.message : "Twilio send failed",
    };
  }
}
