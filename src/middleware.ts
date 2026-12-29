import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "pyg-session";
const PUBLIC = new Set(["/sign-in", "/sign-up", "/api/health", "/manifest.webmanifest", "/sw.js"]);

/**
 * Cheap gate: anything without a session cookie is sent to sign-in (pages) or told 401 (API).
 * The cookie is only checked for presence here; pages, actions and routes verify it against the database.
 */
export function middleware(req: NextRequest) {
  if ((process.env.PYG_AUTH ?? "off").toLowerCase() !== "required") return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (PUBLIC.has(pathname) || pathname.startsWith("/body/") || pathname.startsWith("/icon-")) return NextResponse.next();
  if (req.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "sign in required" }, { status: 401 });
  // Build the redirect from the host the browser used (forwarded headers first), not the bind address the server sees.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const next = pathname !== "/" ? `?next=${encodeURIComponent(pathname + req.nextUrl.search)}` : "";
  return NextResponse.redirect(`${proto}://${host}/sign-in${next}`);
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
