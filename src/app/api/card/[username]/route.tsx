import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { ApiError, handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/site";
import { ringDots } from "@/lib/trust/ring";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

const font = (name: string) => readFile(path.join(process.cwd(), "src/assets", name));
const fonts = Promise.all([font("BeVietnamPro-SemiBold.ttf"), font("BeVietnamPro-ExtraBold.ttf")]);
fonts.catch(() => {}); // Reported when a request awaits it.

const SIZE = 1080;

/** The image sellers post in WhatsApp and Facebook groups. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/card/[username]">) => {
  await enforceLimit(`card:${clientIp(request)}`, 30, 60);
  const { username } = await ctx.params;
  const requested = new URL(request.url).searchParams.get("locale");
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  const db = await getDb();
  const user = await findUserByUsername(db, username);
  if (!user) throw new ApiError("not_found", "user_not_found");
  const trust = await publicTrust(db, user);
  const t = await getTranslations({ locale, namespace: "Trust" });
  const common = await getTranslations({ locale, namespace: "Common" });
  const { dots, tracks } = ringDots(trust.independentCounterparties);
  const [semibold, extrabold] = await fonts;
  const host = new URL(siteUrl()).host;

  const ring =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">` +
    tracks
      .map((r) => `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#2c7a61"/>`)
      .join("") +
    dots.map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="#dcf5e9"/>`).join("") +
    `<circle cx="100" cy="100" r="34" fill="#dcf5e9"/></svg>`;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "56px 64px",
        background: "#0a5c43",
        color: "#ffffff",
        fontFamily: "BeVietnam",
        fontWeight: 600,
      }}
    >
      <div
        style={{ display: "flex", width: "100%", justifyContent: "space-between", fontSize: 38 }}
      >
        <span style={{ fontWeight: 800 }}>Amanah</span>
        <span>{trust.verified ? common("verified") : common("unverified")}</span>
      </div>
      <div style={{ display: "flex", position: "relative", width: 500, height: 500 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered by Satori */}
        <img
          alt=""
          width={500}
          height={500}
          src={`data:image/svg+xml;base64,${Buffer.from(ring).toString("base64")}`}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 500,
            height: 500,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 84,
            fontWeight: 800,
            color: "#0a4533",
          }}
        >
          {trust.username.charAt(0).toUpperCase()}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div
          style={{
            fontSize: trust.username.length > 18 ? 52 : 76,
            fontWeight: 800,
            letterSpacing: "-0.02em",
          }}
        >
          {trust.username}
        </div>
        <div style={{ fontSize: 44, textAlign: "center" }}>
          {t("people", { count: trust.independentCounterparties })}
        </div>
        {trust.problems > 0 && (
          <div style={{ fontSize: 34, marginTop: 8 }}>
            {t("problems", { count: trust.problems })}
          </div>
        )}
      </div>
      <div style={{ fontSize: 32, color: "#dcf5e9" }}>
        {`${t("cardCta")}: ${host}/u/${trust.username}`}
      </div>
    </div>,
    {
      width: SIZE,
      height: SIZE,
      fonts: [
        { name: "BeVietnam", data: semibold, weight: 600 },
        { name: "BeVietnam", data: extrabold, weight: 800 },
      ],
      headers: { "cache-control": "public, max-age=60, s-maxage=300" },
    },
  );
});
