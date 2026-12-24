import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const withLanguage = createMiddleware(routing);
const HOME = new RegExp(`^/(${routing.locales.join("|")})?/?$`);
const REWRITE = "x-middleware-rewrite";

export default function proxy(request: NextRequest) {
  const response = withLanguage(request);
  // Pi Browser says who it is, so people there never download the landing page.
  const pi = /PiBrowser/i.test(request.headers.get("user-agent") ?? "");
  if (pi && HOME.test(request.nextUrl.pathname) && !response.headers.has("location")) {
    const target = new URL(response.headers.get(REWRITE) ?? request.url);
    target.pathname = `${target.pathname.replace(/\/$/, "")}/pi-home`;
    response.headers.delete("x-middleware-next");
    response.headers.set(REWRITE, target.toString());
  }
  return response;
}

export const config = {
  // Pages only: skip the API, Next internals and anything with a file extension
  // (such as Pi's /validation-key.txt). Usernames may contain dots, so trust
  // pages are matched on their own.
  matcher: [
    "/((?!api|_next|_vercel|.*\\..*).*)",
    "/:page(u|join)/:username",
    "/:locale(en|pcm|vi|id|tl|ko|hi)/:page(u|join)/:username",
  ],
};
