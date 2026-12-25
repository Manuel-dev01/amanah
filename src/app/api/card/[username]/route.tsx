import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { ApiError, handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";
import { drawFace, drawPeople, INK, peopleSvg, type PeopleDrawing } from "@/lib/people";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

const SIZE = 1080;
const EDGE = 60;

/**
 * Each font comes in three files by alphabet, so all three are listed. The
 * Playpen ones have their GSUB table removed, because Satori can't read it.
 */
const PARTS = ["latin", "latin-ext", "vietnamese"];
const FACES = [
  { family: "Onest", file: "onest", weight: 500 },
  { family: "Onest", file: "onest", weight: 700 },
  { family: "Playpen", file: "playpen", weight: 800 },
] as const;
const stack = (family: string) => PARTS.map((part) => `${family}-${part}`).join(", ");
const DISPLAY = { fontFamily: stack("Playpen"), fontWeight: 800, letterSpacing: "-0.01em" };

const fonts = Promise.all(
  FACES.flatMap(({ family, file, weight }) =>
    PARTS.map(async (part) => ({
      name: `${family}-${part}`,
      weight,
      data: await readFile(
        path.join(process.cwd(), "src/assets/fonts", `${file}-${part}-${weight}.woff`),
      ),
    })),
  ),
);
fonts.catch(() => {}); // Reported when a request awaits it.

function Drawing({ drawing, width }: { drawing: PeopleDrawing; width: number }) {
  const [, , boxWidth, boxHeight] = drawing.viewBox.split(" ").map(Number);
  const svg = Buffer.from(peopleSvg(drawing)).toString("base64");
  return (
    // eslint-disable-next-line @next/next/no-img-element -- rendered by Satori
    <img
      alt=""
      width={width}
      height={Math.round((width * boxHeight) / boxWidth)}
      src={`data:image/svg+xml;base64,${svg}`}
    />
  );
}

/** The widest row that still leaves room for every row. */
function crowd(count: number, problems: number) {
  const width = SIZE - 2 * 44;
  const height = 480;
  const all = count + problems;
  for (let perRow = Math.min(8, Math.max(all, 3)); ; perRow++) {
    const drawing = drawPeople(all, { perRow, width, problems, maxRadius: 58 });
    if (drawing.height <= height || perRow >= 14)
      return <Drawing drawing={drawing} width={width} />;
  }
}

/** The image sellers post in WhatsApp and Facebook groups. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/card/[username]">) => {
  await enforceLimit(`card:${clientIp(request)}`, 30, 60);
  const { username } = await ctx.params;
  const requested = new URL(request.url).searchParams.get("locale");
  const wanted = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  // Satori can't join Hindi letters and vowel marks, so that card is in English.
  const locale = wanted === "hi" ? "en" : wanted;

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
  const row = { display: "flex", alignItems: "center" } as const;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "#ffffff",
        color: "#14204f",
        fontFamily: stack("Onest"),
        fontWeight: 500,
        fontSize: 36,
        lineHeight: 1.22,
      }}
    >
      <div style={{ ...row, padding: `44px ${EDGE}px 0` }}>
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
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 28 }}>
          <div style={{ ...DISPLAY, fontSize: trust.username.length > 20 ? 40 : 58 }}>
            {trust.username}
          </div>
          <div>{trust.city ? common("cityLine", { status, city: trust.city }) : status}</div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", padding: `16px ${EDGE}px 0` }}>
        <div style={{ ...DISPLAY, fontSize: headline.length > 26 ? 54 : 64, textWrap: "balance" }}>
          {headline}
        </div>
        <div>
          {fresh
            ? t("newShort")
            : trust.cities > 0
              ? t("sentenceCities", { ...figures, cities: trust.cities })
              : t("sentence", figures)}
        </div>
      </div>
      <div style={{ ...row, flex: 1, justifyContent: "center" }}>
        {crowd(count, trust.problems)}
      </div>
      {trust.problems > 0 && (
        <div style={{ ...row, justifyContent: "center", padding: `0 ${EDGE}px 24px` }}>
          <div
            style={{
              ...row,
              background: "#ffeae5",
              color: INK.problem,
              borderRadius: 24,
              padding: "12px 26px 12px 16px",
              fontSize: 38,
              fontWeight: 700,
            }}
          >
            <svg width="52" height="52" viewBox="0 0 24 24" style={{ marginRight: 18 }}>
              <rect width="24" height="24" rx="3" fill={INK.problem} />
              <path d="M10.4 4.5h3.2v9.5h-3.2zM10.4 16.5h3.2v3h-3.2z" fill="#ffffff" />
            </svg>
            {t("problems", { count: trust.problems })}
          </div>
        </div>
      )}
      <div
        style={{
          ...row,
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
