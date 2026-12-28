import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import { handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { Crowd, DISPLAY, fonts, pictureLocale, ROW, SHEET } from "@/lib/card/draw";
import { INK } from "@/lib/people";

/** The picture beside every link that has none of its own. */
export const GET = handle(async (request: Request) => {
  await enforceLimit(`picture:${clientIp(request)}`, 60, 60);
  const t = await getTranslations({ locale: pictureLocale(request), namespace: "Meta" });
  return new ImageResponse(
    <div style={SHEET}>
      <div style={{ display: "flex", flexDirection: "column", padding: "48px 60px 0" }}>
        <div style={{ ...DISPLAY, fontSize: 74, lineHeight: 1.08, textWrap: "balance" }}>
          {t("picture")}
        </div>
        <div style={{ marginTop: 14 }}>{t("pictureBody")}</div>
      </div>
      <div style={{ ...ROW, flex: 1, alignItems: "flex-end", justifyContent: "center" }}>
        <Crowd count={12} width={1200} height={250} />
      </div>
      <div
        style={{
          ...ROW,
          justifyContent: "space-between",
          background: INK.line,
          color: "#ffffff",
          padding: "18px 60px",
          fontSize: 28,
        }}
      >
        <div style={{ ...DISPLAY, fontSize: 46 }}>Amanah</div>
        <div>{t("pictureFoot")}</div>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: await fonts,
      headers: { "cache-control": "public, max-age=86400, s-maxage=86400" },
    },
  );
});
