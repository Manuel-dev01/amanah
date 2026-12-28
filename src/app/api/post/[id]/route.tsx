import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getPathname } from "@/i18n/navigation";
import { ApiError, handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer } from "@/lib/auth/viewer";
import {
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
import { findItem, listingPhoto } from "@/lib/listings/service";
import { PI_NETWORK } from "@/lib/pi/network";
import { drawFace, INK } from "@/lib/people";
import { siteUrl } from "@/lib/site";
import { publicTrust } from "@/lib/trust/service";

const SIZE = 1080;
const EDGE = 52;

/** One thing for sale as a picture to post, with a code that opens its page. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/post/[id]">) => {
  await enforceLimit(`post:${clientIp(request)}`, 30, 60);
  const id = z.uuid().safeParse((await ctx.params).id);
  const db = await getDb();
  const found = id.success ? await findItem(db, id.data) : null;
  // The seller sees it before they show their record. Nobody else does.
  const own = found !== null && (await getViewer(request))?.id === found.seller.id;
  if (!found || (!own && (found.item.hidden || !found.seller.recordPublicAt))) {
    throw new ApiError("not_found", "listing_not_found");
  }
  const { item, seller } = found;
  const locale = pictureLocale(request);
  const [t, common, shop, trust, photo] = await Promise.all([
    getTranslations({ locale, namespace: "Trust" }),
    getTranslations({ locale, namespace: "Common" }),
    getTranslations({ locale, namespace: "Shop" }),
    publicTrust(db, seller),
    item.hasPhoto ? listingPhoto(db, item.id) : null,
  ]);
  const url = siteUrl() + getPathname({ locale, href: `/l/${item.id}` });
  const headline =
    trust.settledTrades === 0
      ? t("newTitle")
      : t("people", { count: trust.independentCounterparties });
  const title = item.title.length > 60 ? `${item.title.slice(0, 58).trimEnd()}…` : item.title;

  return new ImageResponse(
    <div style={SHEET}>
      <div
        style={{
          ...ROW,
          justifyContent: "center",
          height: 520,
          background: "#eef2ff",
          overflow: "hidden",
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- rendered by Satori
          <img
            alt=""
            width={SIZE}
            height={520}
            style={{ objectFit: "cover" }}
            src={`data:image/jpeg;base64,${photo.toString("base64")}`}
          />
        ) : (
          <Drawing drawing={drawFace(seller.username)} width={420} />
        )}
      </div>
      <div style={{ ...ROW, flex: 1, padding: `0 ${EDGE}px` }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, marginRight: 36 }}>
          <div style={{ fontSize: title.length > 30 ? 38 : 46, fontWeight: 700 }}>{title}</div>
          <div style={{ ...DISPLAY, fontSize: 84, lineHeight: 1.1 }}>
            {common("pi", { amount: item.price })}
          </div>
          <div style={{ marginTop: 10, fontSize: 34, fontWeight: 700 }}>{seller.username}</div>
          <div style={{ fontSize: 34 }}>{headline}</div>
          {trust.problems > 0 && (
            <div style={{ display: "flex", marginTop: 8 }}>
              <ProblemBadge>{t("problems", { count: trust.problems })}</ProblemBadge>
            </div>
          )}
        </div>
        <Qr value={url} size={310} />
      </div>
      <div
        style={{
          ...ROW,
          justifyContent: "space-between",
          background: INK.line,
          color: "#ffffff",
          padding: `20px ${EDGE}px`,
          fontSize: 28,
        }}
      >
        <div style={{ ...DISPLAY, fontSize: 46 }}>Amanah</div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div style={{ fontWeight: 700 }}>{shop("postFoot")}</div>
          {PI_NETWORK === "testnet" && <div>{common("testVersion")}</div>}
        </div>
      </div>
    </div>,
    {
      width: SIZE,
      height: SIZE,
      fonts: await fonts,
      headers: {
        "cache-control": own ? "no-store" : "public, max-age=60, s-maxage=60",
      },
    },
  );
});
