import { NextResponse, type NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE } from "@/modules/shared/auth/session";

const PUBLIC_PATHS = [
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const valid = token ? await verifySessionToken(token) : false;
  if (valid) return NextResponse.next();

  // API : 401 JSON (un fetch client ne doit pas suivre une redirection HTML).
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  return redirectToLogin(req);
}

function redirectToLogin(req: NextRequest) {
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Tout, sauf les assets internes Next et deux fichiers racine connus.
    // NE PAS exclure les chemins « contenant un point » : un paramètre
    // dynamique avec un point (/api/mailing/inbox/x.y/pause) contournait
    // alors l'authentification sur toutes les routes API.
    "/((?!_next/static|_next/image|favicon\\.ico$|robots\\.txt$).*)",
  ],
};
