import { NextResponse } from "next/server";
import { testSmtpConnection } from "@/modules/mailing/services/connection-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Test de connexion SMTP sur la configuration enregistrée.
export async function POST() {
  const r = await testSmtpConnection();
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
