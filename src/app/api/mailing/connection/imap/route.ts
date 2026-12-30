import { NextResponse } from "next/server";
import { testImapConnection } from "@/modules/mailing/services/connection-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Test de connexion IMAP sur la configuration enregistrée.
export async function POST() {
  const r = await testImapConnection();
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
