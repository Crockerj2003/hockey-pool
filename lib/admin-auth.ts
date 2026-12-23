import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";

export const ADMIN_COOKIE = "hp_admin";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function adminSessionToken(): string | null {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return null;
  return createHmac("sha256", password).update("hockey-pool-admin").digest("hex");
}

function bearerToken(request: NextRequest): string {
  return request.headers.get("authorization")?.replace("Bearer ", "") ?? "";
}

export function isAdminRequest(request: NextRequest): boolean {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return false;

  const token = bearerToken(request);
  if (token && safeEqual(token, password)) return true;

  const expected = adminSessionToken();
  const cookie = request.cookies.get(ADMIN_COOKIE)?.value;
  return !!expected && !!cookie && safeEqual(cookie, expected);
}

export function isCronOrAdminRequest(request: NextRequest): boolean {
  if (isAdminRequest(request)) return true;
  const cronSecret = process.env.CRON_SECRET;
  const token = bearerToken(request);
  return !!cronSecret && !!token && safeEqual(token, cronSecret);
}
