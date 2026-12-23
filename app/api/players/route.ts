import { NextRequest, NextResponse } from "next/server";
import { supabase, getServiceSupabase } from "@/lib/supabase";
import { isAdminRequest } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

// GET /api/players?all=true to include inactive players
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get("all") === "true";

  let query = supabase.from("players").select("id,name,is_active,created_at");
  if (!includeAll) {
    query = query.eq("is_active", true);
  }
  const { data: players, error } = await query.order("name", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch players" },
      { status: 500 }
    );
  }

  return NextResponse.json({ players: players || [] });
}

// POST /api/players - Add a new player (admin only)
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { name } = await request.json();
    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Name is required" },
        { status: 400 }
      );
    }

    const serviceSupabase = getServiceSupabase();
    const { data, error } = await serviceSupabase
      .from("players")
      .insert({ name: name.trim() })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "A player with that name already exists" },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ player: data });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }
}

// PATCH /api/players - Toggle player active status (admin only)
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id, is_active, name } = await request.json();
    const serviceSupabase = getServiceSupabase();
    const update: { is_active?: boolean; name?: string } = {};
    if (typeof is_active === "boolean") update.is_active = is_active;
    if (typeof name === "string" && name.trim()) update.name = name.trim();

    if (!id || Object.keys(update).length === 0) {
      return NextResponse.json(
        { error: "id and a name or active flag are required" },
        { status: 400 }
      );
    }

    const { data, error } = await serviceSupabase
      .from("players")
      .update(update)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ player: data });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }
}
