import { NextResponse } from "next/server";
import { z } from "zod";
import { signatureCfgSchema } from "@/modules/mailing/domain/signature";
import { sendSignatureTest } from "@/modules/mailing/services/signature-test";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  to: z.string().email(),
  signature: signatureCfgSchema,
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Adresse ou signature invalide" }, { status: 400 });
  }
  const res = await sendSignatureTest(parsed.data);
  return NextResponse.json(res, { status: res.ok ? 200 : 502 });
}
