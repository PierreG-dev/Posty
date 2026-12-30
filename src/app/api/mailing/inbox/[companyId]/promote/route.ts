import { NextResponse } from "next/server";
import { promoteToClient } from "@/modules/mailing/services/contact-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// §8.2 — « Passer en CLIENT dans Twenty » : seul cas où Posty change le
// statut Twenty, toujours sur action humaine explicite.
export async function POST(_req: Request, ctx: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await ctx.params;
  const r = await promoteToClient(companyId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
