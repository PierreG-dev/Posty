import { NextResponse } from "next/server";
import { removeSuppression } from "@/modules/mailing/repositories/suppressions-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Retire une entrée : l'adresse redevient joignable (séquence au prochain 6:00).
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{24}$/i.test(id)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  const ok = await removeSuppression(id);
  if (!ok) return NextResponse.json({ error: "Entrée introuvable" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
