import { NextResponse } from "next/server";
import { clearServerCache } from "@/lib/health-service";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { deleteStatusBlock } from "@/lib/db";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const n = Number(id);
  if (!Number.isInteger(n)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  await deleteStatusBlock(n);
  clearServerCache();
  return NextResponse.json({ ok: true });
}
