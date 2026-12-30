import { NextResponse } from "next/server";
import { testMailInputSchema } from "@/modules/mailing/domain/test-mail";
import { sendTestMail } from "@/modules/mailing/services/test-mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const parsed = testMailInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Paramètres invalides", issues: parsed.error.issues }, { status: 400 });
  }
  const res = await sendTestMail(parsed.data);
  if (!res.ok) return NextResponse.json({ ok: false, error: res.message }, { status: 422 });
  return NextResponse.json(res);
}
