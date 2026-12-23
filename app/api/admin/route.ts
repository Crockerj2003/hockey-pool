import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase";
import {
  ADMIN_COOKIE,
  adminSessionToken,
  isAdminRequest,
} from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return NextResponse.json({ authenticated: isAdminRequest(request) });
}

// POST /api/admin - Verify admin password
export async function POST(request: NextRequest) {
  try {
    const { password } = await request.json();

    if (password !== process.env.ADMIN_PASSWORD) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }

    const token = adminSessionToken();
    const response = NextResponse.json({ success: true });
    if (token) {
      response.cookies.set(ADMIN_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 14,
      });
    }
    return response;
  } catch {
    return NextResponse.json(
      { error: "Invalid request" },
      { status: 400 }
    );
  }
}

// PATCH /api/admin - Override a game winner (admin only)
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { game_id, winner } = await request.json();
    const serviceSupabase = getServiceSupabase();

    // Update the game winner and status
    const { error: gameError } = await serviceSupabase
      .from("games")
      .update({ winner, status: "final" })
      .eq("id", game_id);

    if (gameError) {
      return NextResponse.json(
        { error: gameError.message },
        { status: 500 }
      );
    }

    // Update picks correctness
    if (winner) {
      await serviceSupabase
        .from("picks")
        .update({ is_correct: true })
        .eq("game_id", game_id)
        .eq("picked_team", winner);

      await serviceSupabase
        .from("picks")
        .update({ is_correct: false })
        .eq("game_id", game_id)
        .neq("picked_team", winner);
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Invalid request" },
      { status: 400 }
    );
  }
}
