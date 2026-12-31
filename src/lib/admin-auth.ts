import { cookies } from "next/headers";
import { signSessionToken, verifySessionToken } from "./crypto";

export const ADMIN_COOKIE_NAME = "webfit_admin_session";

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function createAdminSessionCookieValue(): string {
  const payload = `admin:${Date.now()}`;
  return signSessionToken(payload);
}

export function isCronOrAdminAuthorized(request: Request): boolean {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }
  return false;
}
