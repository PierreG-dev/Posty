import { NextResponse } from "next/server";
import { mailSettingsInputSchema } from "@/modules/mailing/domain/mail-settings";
import {
  getMailSettingsForUi,
  updateMailSettings,
} from "@/modules/mailing/repositories/mail-settings-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Les réponses ne contiennent jamais les mots de passe (B8). Au PUT, un
// `pass` vide signifie « inchangé ».
export async function GET() {
  const settings = await getMailSettingsForUi();
  return NextResponse.json({ settings });
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = mailSettingsInputSchema.partial().safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload invalide", issues: parsed.error.issues }, { status: 400 });
  }
  await updateMailSettings(parsed.data);
  const settings = await getMailSettingsForUi();
  return NextResponse.json({ settings });
}
