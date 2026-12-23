import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Pages only: skip the API, Next internals and anything with a file extension
  // (such as Pi's /validation-key.txt). Usernames may contain dots, so trust
  // pages are matched on their own.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)", "/u/:username", "/:locale(en|vi|id)/u/:username"],
};
