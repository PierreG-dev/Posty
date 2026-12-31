import { NextResponse } from "next/server";
import { suppressionInputSchema } from "@/modules/mailing/domain/suppression";
import { addSuppressionEntry } from "@/modules/mailing/services/suppressions";
import { listSuppressions } from "@/modules/mailing/repositories/suppressions-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ suppressions: await listSuppressions() });
}

// Ajout manuel : adresse (contact@ecole.fr) ou domaine entier (@ecole.fr).
export async function POST(req: Request) {
  const parsed = suppressionInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
  const r = await addSuppressionEntry(parsed.data);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
