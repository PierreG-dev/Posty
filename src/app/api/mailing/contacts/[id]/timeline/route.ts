import { NextResponse } from "next/server";
import { getContactTimeline } from "@/modules/mailing/services/contact-timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return NextResponse.json({ events: await getContactTimeline(id) });
}
