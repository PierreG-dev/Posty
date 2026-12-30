import { NextResponse } from "next/server";
import { pauseManually } from "@/modules/mailing/services/contact-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Pause manuelle : sort le contact de la séquence, annule ce qui attend.
export async function POST(_req: Request, ctx: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await ctx.params;
  const r = await pauseManually(companyId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
