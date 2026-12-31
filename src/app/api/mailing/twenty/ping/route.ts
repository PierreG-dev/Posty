import { NextResponse } from "next/server";
import { testTwentyConnection } from "@/modules/mailing/services/connection-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Test de connexion Twenty (résultat mémorisé pour les réglages et la checklist).
export async function POST() {
  const { status, ...r } = await testTwentyConnection();
  return NextResponse.json(r, { status: status ?? (r.ok ? 200 : 502) });
}
