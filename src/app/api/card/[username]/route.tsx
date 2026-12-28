import { ImageResponse } from "next/og";
import { getFormatter, getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { ApiError, handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer } from "@/lib/auth/viewer";
import {
  Crowd,
  DISPLAY,
  Drawing,
  fonts,
  pictureLocale,
  ProblemBadge,
  Qr,
  ROW,
  SHEET,
} from "@/lib/card/draw";
import { getDb } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";
import { drawFace, INK } from "@/lib/people";
import { siteUrl } from "@/lib/site";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

const SIZE = 1080;
const EDGE = 60;

/** The image sellers post in WhatsApp and Facebook groups. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/card/[username]">) => {
  await enforceLimit(`card:${clientIp(request)}`, 30, 60);
  const { username } = await ctx.params;
  const locale = pictureLocale(request);

  const db = await getDb();
  const user = await findUserByUsername(db, username);
  // The owner sees it before they decide to show it. Nobody else does.
  const own = user !== null && (await getViewer(request))?.id === user.id;
  if (!user || (!user.recordPublicAt && !own)) throw new ApiError("not_found", "user_not_found");
  const trust = await publicTrust(db, user);
  const [t, common, format] = await Promise.all([
    getTranslations({ locale, namespace: "Trust" }),
    getTranslations({ locale, namespace: "Common" }),
    getFormatter({ locale }),
  ]);
  const count = trust.independentCounterparties;
  const fresh = trust.settledTrades === 0;
  const status = common(trust.walletLinked ? "walletLinked" : "walletNotLinked");
  const headline = fresh ? t("newTitle") : t("people", { count });
  const figures = { trades: trust.settledTrades, days: trust.daysActive };
  const url = siteUrl() + getPathname({ locale, href: `/u/${trust.username}` });

  return new ImageResponse(
    <div style={SHEET}>
      <div style={{ ...ROW, padding: `44px ${EDGE}px 0` }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            width: 118,
            height: 118,
            borderRadius: 33,
            background: "#eef2ff",
            overflow: "hidden",
          }}
        >
          <Drawing drawing={drawFace(trust.username)} width={118} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, margin: "0 28px" }}>
          <div style={{ ...DISPLAY, fontSize: trust.username.length > 20 ? 40 : 58 }}>
            {trust.username}
          </div>
          <div>{trust.city ? common("cityLine", { status, city: trust.city }) : status}</div>
        </div>
        <Qr value={url} size={170} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", padding: `16px ${EDGE}px 0` }}>
        <div style={{ ...DISPLAY, fontSize: headline.length > 26 ? 54 : 64, textWrap: "balance" }}>
          {headline}
        </div>
        <div style={{ textWrap: "balance" }}>
          {fresh
            ? t("newShort")
            : trust.cities > 0
              ? t("sentenceCities", { ...figures, cities: trust.cities })
              : t("sentence", figures)}
        </div>
      </div>
      {trust.earlierProblems > 0 && (
        <div style={{ padding: `10px ${EDGE}px 0`, color: INK.problem, fontWeight: 700 }}>
          {t("startedAgain", { count: trust.earlierProblems })}
        </div>
      )}
      <div style={{ ...ROW, flex: 1, justifyContent: "center" }}>
        <Crowd
          count={count}
          problems={trust.problems}
          width={SIZE - 2 * 44}
          height={trust.problemsGivenBack ? 430 : 470}
        />
      </div>
      {trust.problems > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: `0 ${EDGE}px 24px`,
          }}
        >
          <ProblemBadge>{t("problems", { count: trust.problems })}</ProblemBadge>
          {trust.problemsGivenBack > 0 && (
            <div style={{ fontSize: 30, fontWeight: 700, marginTop: 6 }}>
              {trust.problemsGivenBack >= trust.problems
                ? t("givenBack")
                : t("givenBackSome", { count: trust.problemsGivenBack })}
            </div>
          )}
        </div>
      )}
      <div
        style={{
          ...ROW,
          justifyContent: "space-between",
          background: INK.line,
          color: "#ffffff",
          padding: `24px ${EDGE}px`,
          fontSize: 30,
        }}
      >
        <div style={{ ...DISPLAY, fontSize: 50 }}>Amanah</div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            maxWidth: 700,
            textAlign: "right",
          }}
        >
          <div style={{ fontWeight: 700 }}>{t("liveRecord")}</div>
          {PI_NETWORK === "testnet" && <div>{common("testVersion")}</div>}
          <div>{t("asOf", { date: format.dateTime(new Date(), { dateStyle: "long" }) })}</div>
        </div>
      </div>
    </div>,
    {
      width: SIZE,
      height: SIZE,
      fonts: await fonts,
      // A record can be switched off, so no copy may outlive that for long.
      headers: {
        "cache-control": user.recordPublicAt ? "public, max-age=60, s-maxage=60" : "no-store",
      },
    },
  );
});
