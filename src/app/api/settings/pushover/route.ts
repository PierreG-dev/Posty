import { NextResponse } from "next/server";
import { z } from "zod";
import { getPushoverStatus, updatePushover } from "@/modules/shared/settings/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Les clés ne sont jamais renvoyées au navigateur ; une clé vide au PUT
// signifie « inchangée ».
const bodySchema = z.object({
  enabled: z.boolean(),
  userKey: z.string().trim().max(100).nullable().optional(),
  appToken: z.string().trim().max(100).nullable().optional(),
});

export async function GET() {
  return NextResponse.json({ pushover: await getPushoverStatus() });
}

export async function PUT(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload invalide", issues: parsed.error.issues }, { status: 400 });
  }
  return NextResponse.json({ pushover: await updatePushover(parsed.data) });
}
