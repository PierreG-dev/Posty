import { NextResponse } from "next/server";
import { markCancelled } from "@/modules/mailing/repositories/mail-queue-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Seule une entrée `pending` est annulable depuis l'UI : une `sending` est
// déjà entre les mains du sender, une `sent` est partie.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ok = await markCancelled(id, "manual", ["pending"]);
  if (!ok) return NextResponse.json({ error: "non annulable" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
