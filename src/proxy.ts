import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const withLanguage = createMiddleware(routing);
const HOME = new RegExp(`^/(${routing.locales.join("|")})?/?$`);

export default function proxy(request: NextRequest) {
  const response = withLanguage(request);
  const { pathname } = request.nextUrl;
  if (!HOME.test(pathname)) return response;
  // Pi Browser says who it is, so people there never download the landing page.
  const pi = /PiBrowser/i.test(request.headers.get("user-agent") ?? "");
  const redirected = response.headers.get("location");
  if (!pi && !redirected) return response;
  // "/" is where Pi opens the app. Answered straight away, in the phone's
  // language: a redirect costs a slow phone another round trip.
  const target = new URL(redirected ?? request.url, request.url);
  target.pathname = `${target.pathname.replace(/\/$/, "")}${pi ? "/pi-home" : ""}`;
  return NextResponse.rewrite(target);
}

export const config = {
  // Pages only: skip the API, Next internals and anything with a file extension
  // (such as Pi's /validation-key.txt). Usernames may contain dots, so trust
  // pages are matched on their own.
  matcher: [
    "/((?!api|pinet|_next|_vercel|.*\\..*).*)",
    "/:page(u|join)/:username",
    "/:locale(en|pcm|vi|id|tl|ko|hi)/:page(u|join)/:username",
  ],
};
