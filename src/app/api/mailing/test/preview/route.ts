import { NextResponse } from "next/server";
import { testMailPreviewInputSchema } from "@/modules/mailing/domain/test-mail";
import { buildTestMail } from "@/modules/mailing/services/test-mail";
import { GREETING_FALLBACK } from "@/modules/mailing/services/greeting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Rendu seul : aucune écriture (ni file, ni journal, ni salutation persistée).
// Accepte un brouillon de template (éditeur de séquence) et une adresse vide.
export async function POST(req: Request) {
  const parsed = testMailPreviewInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Paramètres invalides", issues: parsed.error.issues }, { status: 400 });
  }
  // Aperçu en direct de l'éditeur (rappelé à chaque pause de frappe) : jamais
  // d'appel IA pour une salutation manquante, on affiche le repli.
  const deps = parsed.data.draftTemplate ? { generate: async () => GREETING_FALLBACK } : {};
  const res = await buildTestMail(parsed.data, deps);
  if (!res.ok) return NextResponse.json({ ok: false, error: res.message }, { status: 422 });
  return NextResponse.json(res);
}
