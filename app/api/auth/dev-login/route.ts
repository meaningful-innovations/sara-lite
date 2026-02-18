import { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import bcrypt from "bcrypt";
import { prisma } from "@/lib/prisma";

const DEV_USER_EMAIL = "dev@test.com";
const DEV_USER_PASSWORD = "devpass123";
const COOKIE_NAME = "next-auth.session-token";
const MAX_AGE = 30 * 24 * 60 * 60; // 30 days

/**
 * GET /api/auth/dev-login?redirect=/embed/insight
 * Development only: creates a session for dev@test.com (creating the user if needed)
 * and redirects to the given URL with the session cookie set.
 * Disabled in production.
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not available in production" }, { status: 404 });
  }

  const redirectTo = request.nextUrl.searchParams.get("redirect") ?? "/embed/insight";
  const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "NEXTAUTH_SECRET not set" },
      { status: 500 }
    );
  }

  let user = await prisma.user.findUnique({
    where: { email: DEV_USER_EMAIL },
  });

  if (!user) {
    const hashedPassword = await bcrypt.hash(DEV_USER_PASSWORD, 12);
    user = await prisma.user.create({
      data: {
        name: "Dev User",
        email: DEV_USER_EMAIL,
        password: hashedPassword,
      },
    });
  } else if (!user.password) {
    const hashedPassword = await bcrypt.hash(DEV_USER_PASSWORD, 12);
    user = await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });
  }

  const token = await encode({
    secret,
    token: {
      sub: user.id,
      id: user.id,
      name: user.name ?? "Dev User",
      email: user.email,
      picture: user.image ?? null,
    },
    maxAge: MAX_AGE,
  });

  const url = redirectTo.startsWith("/") ? new URL(redirectTo, baseUrl) : new URL(redirectTo);
  const res = NextResponse.redirect(url);
  res.cookies.set(COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: MAX_AGE,
    secure: baseUrl.startsWith("https://"),
  });

  return res;
}
