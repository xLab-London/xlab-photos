import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/engine";
import { isAuthConfigured } from "@/lib/platform/config";
import { driveBrowserEnabled } from "@/lib/integrations/drive-config";
import { resolveLocale, LOCALE_COOKIE, localizedPath } from "@/lib/locale";
function secure(response: NextResponse) {
  const media =
    process.env.STORAGE_PROVIDER === "s3" && process.env.S3_ENDPOINT
      ? new URL(process.env.S3_ENDPOINT).origin
      : "";
  const drive = driveBrowserEnabled();
  const googleScript = drive
    ? " https://apis.google.com https://www.gstatic.com"
    : "";
  const googleConnect = drive
    ? " https://www.googleapis.com https://accounts.google.com https://apis.google.com"
    : "";
  const googleFrame = drive
    ? " https://docs.google.com https://accounts.google.com https://drive.google.com"
    : "";
  const script = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  response.headers.set(
    "Content-Security-Policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline'${script}${googleScript}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${media}; media-src 'self' blob: ${media}; connect-src 'self' ${media}${googleConnect}; frame-src 'self'${googleFrame}; frame-ancestors 'self'; base-uri 'self'; form-action 'self'`,
  );
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const h = new Headers(request.headers);
  h.delete("x-xlab-workspace");
  const locale = resolveLocale(request.nextUrl.searchParams.get("lang"), request.cookies.get(LOCALE_COOKIE)?.value);
  h.set("x-xlab-locale", locale);
  h.set("x-xlab-public-page", ["/login", "/reset-password"].includes(path) ? "1" : "0");
  if (
    !isAuthConfigured() ||
    path.startsWith("/api/auth/") ||
    path.startsWith("/api/storage/") ||
    path === "/api/health" ||
    path === "/login" ||
    path === "/reset-password"
  )
    return secure(NextResponse.next({ request: { headers: h } }));
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) {
    if (path.startsWith("/api/"))
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    const url = new URL(localizedPath("/login", locale), request.url);
    url.searchParams.set("next", path);
    return secure(NextResponse.redirect(url));
  }
  const match = /^\/w\/([a-z0-9-]+)(\/.*)?$/.exec(path);
  if (match) {
    h.set("x-xlab-workspace", match[1]);
    const url = request.nextUrl.clone();
    url.pathname = match[2] ?? "/";
    return secure(NextResponse.rewrite(url, { request: { headers: h } }));
  }
  return secure(NextResponse.next({ request: { headers: h } }));
}
export const config = {
  matcher: ["/((?!_next/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
