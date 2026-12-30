import { NextResponse } from "next/server";
import { listAllCompanies, twentyFromEnv, type CompanyStatus, COMPANY_STATUSES } from "@/modules/mailing/twenty";
import { listMetaByIds } from "@/modules/mailing/repositories/company-meta-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Plafond dur pour éviter qu'un compte Twenty énorme ne fasse exploser la
// requête. 500 couvre largement le cas mono-utilisateur (~quelques centaines
// de sociétés). Au-delà, on renvoie ce qu'on a et on documente `truncated`.
const MAX_ITEMS = 500;

function parseStatus(v: string | null): CompanyStatus | undefined {
  if (!v) return undefined;
  return (COMPANY_STATUSES as readonly string[]).includes(v) ? (v as CompanyStatus) : undefined;
}

export async function GET(req: Request) {
  const client = twentyFromEnv();
  if (!client) {
    return NextResponse.json(
      { error: "TWENTY_API_URL ou TWENTY_API_KEY manquant dans .env" },
      { status: 503 },
    );
  }
  const url = new URL(req.url);
  const status = parseStatus(url.searchParams.get("status"));
  const isAutoParam = url.searchParams.get("isAutoHandled");
  const isAutoHandled = isAutoParam == null ? undefined : isAutoParam === "true";
  const requested = Math.min(MAX_ITEMS, Number(url.searchParams.get("limit")) || 50);

  const { items, truncated } = await listAllCompanies(client, { status, isAutoHandled, max: requested });

  const metas = await listMetaByIds(items.map((c) => c.id));

  const contacts = items.map((c) => ({
    ...c,
    meta: metas.get(c.id) ?? null,
  }));

  return NextResponse.json({ contacts, truncated });
}
