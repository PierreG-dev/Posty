import { NextResponse } from "next/server";
import { cancelPendingForCompany } from "@/modules/mailing/repositories/mail-queue-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Annule toutes les entrées `pending` d'un contact (les `sending` sont déjà
// entre les mains du sender). Libère les steps : un ré-enfilement reste
// possible plus tard (active=false).
export async function POST(_req: Request, ctx: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await ctx.params;
  const cancelled = await cancelPendingForCompany(companyId, "manual");
  return NextResponse.json({ ok: true, cancelled });
}
