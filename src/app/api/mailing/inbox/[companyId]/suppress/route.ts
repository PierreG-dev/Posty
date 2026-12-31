import { NextResponse } from "next/server";
import { z } from "zod";
import { suppressContact } from "@/modules/mailing/services/contact-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ reason: z.string().trim().max(200).default("") }).default({ reason: "" });

// « Ne plus contacter » : ajoute l'adresse du contact à la liste d'exclusion.
export async function POST(req: Request, ctx: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await ctx.params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
  const r = await suppressContact(companyId, parsed.data.reason);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
