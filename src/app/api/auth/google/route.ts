import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getGoogleAuthUrl, isGoogleOAuthConfigured } from "@/lib/google-health";

export async function GET(request: Request) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.redirect(new URL("/connect?error=unauthorized", request.url));
  }

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/connect?error=missing_google_env", request.url),
    );
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  const redirectUri = `${origin.replace(/\/$/, "")}/api/auth/google/callback`;
  const state = crypto.randomBytes(16).toString("hex");

  const authUrl = getGoogleAuthUrl(redirectUri, state);
  const res = NextResponse.redirect(authUrl);
  res.cookies.set("webfit_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
