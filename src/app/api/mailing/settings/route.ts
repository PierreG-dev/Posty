import { NextResponse } from "next/server";
import { mailSettingsInputSchema } from "@/modules/mailing/domain/mail-settings";
import {
  getMailSettingsForUi,
  MailSettingsCredentialError,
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
    // Le message détaillé remonte dans le toast : « Payload invalide » seul ne dit pas quel champ corriger.
    const detail = parsed.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; ");
    return NextResponse.json({ error: `Payload invalide — ${detail}`, issues: parsed.error.issues }, { status: 400 });
  }
  try {
    await updateMailSettings(parsed.data);
  } catch (err) {
    if (err instanceof MailSettingsCredentialError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
  const settings = await getMailSettingsForUi();
  return NextResponse.json({ settings });
}
