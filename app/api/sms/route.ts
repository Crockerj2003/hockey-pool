import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase";
import { normalizePhone, phoneLast4, toNorthAmericanTenDigit } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const playerId = request.nextUrl.searchParams.get("player_id");
  if (!playerId) {
    return NextResponse.json({ error: "player_id is required" }, { status: 400 });
  }

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("sms_subscriptions")
    .select("phone_e164,remind_to_pick,weekend_updates")
    .eq("player_id", playerId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ subscribed: false, setup_required: true });
  }
  if (!data) {
    return NextResponse.json({ subscribed: false });
  }

  return NextResponse.json({
    subscribed: true,
    phone_last4: phoneLast4(data.phone_e164),
    remind_to_pick: data.remind_to_pick,
    weekend_updates: data.weekend_updates,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const playerId = typeof body.player_id === "string" ? body.player_id : "";
    const phone = normalizePhone(typeof body.phone === "string" ? body.phone : "");
    const remindToPick = body.remind_to_pick !== false;
    const weekendUpdates = body.weekend_updates !== false;

    if (!playerId || !phone || !toNorthAmericanTenDigit(phone)) {
      return NextResponse.json(
        { error: "Choose your name and enter a Canadian or US phone number." },
        { status: 400 }
      );
    }
    if (!remindToPick && !weekendUpdates) {
      return NextResponse.json(
        { error: "Choose pick reminders, weekend updates, or both." },
        { status: 400 }
      );
    }

    const supabase = getServiceSupabase();
    const { data: player } = await supabase
      .from("players")
      .select("id,is_active")
      .eq("id", playerId)
      .maybeSingle();
    if (!player?.is_active) {
      return NextResponse.json({ error: "Player not found" }, { status: 404 });
    }

    const { error } = await supabase.from("sms_subscriptions").upsert({
      player_id: playerId,
      phone_e164: phone,
      remind_to_pick: remindToPick,
      weekend_updates: weekendUpdates,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      return NextResponse.json(
        { error: "Phone signup is not set up yet." },
        { status: 503 }
      );
    }

    return NextResponse.json({
      subscribed: true,
      phone_last4: phoneLast4(phone),
      remind_to_pick: remindToPick,
      weekend_updates: weekendUpdates,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const playerId = request.nextUrl.searchParams.get("player_id");
  if (!playerId) {
    return NextResponse.json({ error: "player_id is required" }, { status: 400 });
  }
  const supabase = getServiceSupabase();
  await supabase.from("sms_subscriptions").delete().eq("player_id", playerId);
  return NextResponse.json({ subscribed: false });
}
