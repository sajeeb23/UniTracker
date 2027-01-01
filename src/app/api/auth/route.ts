import crypto from "node:crypto";
import { NextResponse } from "next/server";

const COOKIE_NAME = "unitracker_auth";

function signToken(password: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`unitracker:${password}`)
    .digest("hex");
}

export async function POST(req: Request) {
  const appPassword = process.env.APP_PASSWORD;
  if (!appPassword) {
    return NextResponse.json({ ok: true });
  }

  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!body.password || body.password !== appPassword) {
    return NextResponse.json({ error: "Incorrect password or PIN" }, { status: 401 });
  }

  const secret = process.env.AUTH_SECRET || appPassword;
  const token = signToken(appPassword, secret);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
