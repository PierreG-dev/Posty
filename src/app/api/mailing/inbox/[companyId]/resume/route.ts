import { NextResponse } from "next/server";
import { resumeSequence } from "@/modules/mailing/services/contact-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// §8.2 — « Reprendre la séquence » : lève la pause. Pas de ré-enfilement
// immédiat : le job d'éligibilité du lendemain s'en charge.
export async function POST(_req: Request, ctx: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await ctx.params;
  const r = await resumeSequence(companyId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
