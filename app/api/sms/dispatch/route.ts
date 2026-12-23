import { NextRequest, NextResponse } from "next/server";
import { isCronOrAdminRequest } from "@/lib/admin-auth";
import { getCurrentWeekendDates } from "@/lib/dates";
import { getServiceSupabase } from "@/lib/supabase";
import {
  prepareWeekendMessages,
  sendSms,
  smsConfigured,
  SmsKind,
} from "@/lib/sms";

export const dynamic = "force-dynamic";

function kindForNow(forced: string | null): SmsKind | null {
  if (
    forced === "reminder" ||
    forced === "saturday" ||
    forced === "sunday" ||
    forced === "monday"
  ) {
    return forced;
  }
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Halifax",
    weekday: "short",
  }).format(new Date());
  if (weekday === "Thu") return "reminder";
  if (weekday === "Sat") return "saturday";
  if (weekday === "Sun") return "sunday";
  if (weekday === "Mon") return "monday";
  return null;
}

async function resolveWeekId(requested: string | null): Promise<string | null> {
  const supabase = getServiceSupabase();
  if (requested) return requested;
  const { friday, sunday } = getCurrentWeekendDates();
  const { data } = await supabase
    .from("weeks")
    .select("id")
    .eq("start_date", friday)
    .eq("end_date", sunday)
    .maybeSingle();
  return data?.id || null;
}

async function handle(request: NextRequest) {
  if (!isCronOrAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const kind = kindForNow(request.nextUrl.searchParams.get("kind"));
  const weekId = await resolveWeekId(request.nextUrl.searchParams.get("week_id"));
  const dryRun = request.nextUrl.searchParams.get("dry_run") === "1";
  if (!kind || !weekId) {
    return NextResponse.json({ prepared: [], skipped: true });
  }

  const prepared = await prepareWeekendMessages(weekId, kind);
  if (dryRun) {
    return NextResponse.json({
      kind,
      week_id: weekId,
      dry_run: true,
      sms_configured: smsConfigured(),
      prepared,
    });
  }

  const supabase = getServiceSupabase();
  let sent = 0;
  let skipped = 0;
  const requests = [];
  for (const message of prepared) {
    const { data: existing } = await supabase
      .from("sms_log")
      .select("id")
      .eq("player_id", message.player_id)
      .eq("kind", message.kind)
      .eq("week_id", message.week_id)
      .maybeSingle();
    if (existing) {
      skipped += 1;
      continue;
    }
    const { data: subscription } = await supabase
      .from("sms_subscriptions")
      .select("phone_e164")
      .eq("player_id", message.player_id)
      .maybeSingle();
    if (!subscription || !smsConfigured()) {
      skipped += 1;
      continue;
    }
    const result = await sendSms(subscription.phone_e164, message.body);
    requests.push({
      player_name: message.player_name,
      url: result.url,
      from: result.from,
      to_last4: result.to_last4,
      text: result.text,
      accepted: result.accepted,
      provider_status: result.provider_status,
      provider_sid: result.provider_sid,
      provider_message: result.provider_message,
    });
    if (!result.accepted) continue;
    await supabase.from("sms_log").insert({
      player_id: message.player_id,
      kind: message.kind,
      week_id: message.week_id,
      body: message.body,
    });
    sent += 1;
  }

  return NextResponse.json({ kind, week_id: weekId, sent, skipped, requests });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
