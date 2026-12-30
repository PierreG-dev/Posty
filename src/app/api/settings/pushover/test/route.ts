import { NextResponse } from "next/server";
import { notify } from "@/modules/shared/pushover/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const ok = await notify("Posty", "🔔 Notification de test — Pushover est bien configuré.", 0, "/mailing");
  if (!ok) {
    return NextResponse.json(
      { ok: false, error: "Rien n'est parti : Pushover désactivé, clés manquantes ou refusées par l'API." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true });
}
