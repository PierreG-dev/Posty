import { NextResponse } from "next/server";
import { testMailInputSchema } from "@/modules/mailing/domain/test-mail";
import { buildTestMail } from "@/modules/mailing/services/test-mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Rendu seul : aucune écriture (ni file, ni journal, ni salutation persistée).
export async function POST(req: Request) {
  const parsed = testMailInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Paramètres invalides", issues: parsed.error.issues }, { status: 400 });
  }
  const res = await buildTestMail(parsed.data);
  if (!res.ok) return NextResponse.json({ ok: false, error: res.message }, { status: 422 });
  return NextResponse.json(res);
}
