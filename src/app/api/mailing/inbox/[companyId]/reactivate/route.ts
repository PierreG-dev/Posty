import { NextResponse } from "next/server";
import { reactivateBounced } from "@/modules/mailing/services/contact-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Réhabilite un hard bounce : efface le bounce, remet isAutoHandled=true.
export async function POST(_req: Request, ctx: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await ctx.params;
  const r = await reactivateBounced(companyId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
