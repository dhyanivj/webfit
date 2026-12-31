import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { exchangeCodeForTokens, syncGoogleHealthData } from "@/lib/google-health";

export async function GET(request: Request) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.redirect(new URL("/connect?error=unauthorized", request.url));
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      new URL(`/connect?error=${encodeURIComponent(oauthError)}`, request.url),
    );
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("webfit_oauth_state")?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/connect?error=invalid_state", request.url));
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL || url.origin;
  const redirectUri = `${origin.replace(/\/$/, "")}/api/auth/google/callback`;

  try {
    await exchangeCodeForTokens(code, redirectUri);
    // Run an initial 30-day backfill sync so the dashboard immediately has history
    await syncGoogleHealthData(30).catch(() => {});
    const res = NextResponse.redirect(new URL("/connect?connected=1", request.url));
    res.cookies.delete("webfit_oauth_state");
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "OAuth callback failed";
    return NextResponse.redirect(
      new URL(`/connect?error=${encodeURIComponent(message)}`, request.url),
    );
  }
}
