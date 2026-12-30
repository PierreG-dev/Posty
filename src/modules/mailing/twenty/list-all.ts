import type { ListCompaniesOptions, TwentyClient, TwentyCompany } from "./types";

// Twenty pagine côté serveur (~60/page) et ignore un `limit` supérieur à sa
// taille de page. Un seul `listCompanies` ne voit donc que la 1re page : tout
// appelant qui veut « toutes les sociétés » DOIT passer par ici.

const PAGE_SIZE = 60;

export interface ListAllOptions extends Omit<ListCompaniesOptions, "limit" | "cursor"> {
  /** Plafond dur (défaut 5000). Au-delà, `truncated=true`. */
  max?: number;
}

export interface ListAllResult {
  items: TwentyCompany[];
  truncated: boolean;
}

export async function listAllCompanies(
  client: TwentyClient,
  opts: ListAllOptions = {},
): Promise<ListAllResult> {
  const { max = 5000, ...filters } = opts;
  const items: TwentyCompany[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  // Garde-fou anti-boucle si Twenty renvoyait toujours le même cursor.
  const seenCursors = new Set<string>();

  for (;;) {
    const res = await client.listCompanies({
      ...filters,
      limit: Math.min(PAGE_SIZE, max - items.length),
      cursor,
    });
    for (const c of res.items) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      items.push(c);
    }
    if (!res.nextCursor || seenCursors.has(res.nextCursor)) {
      return { items, truncated: false };
    }
    if (items.length >= max) return { items, truncated: true };
    seenCursors.add(res.nextCursor);
    cursor = res.nextCursor;
  }
}
