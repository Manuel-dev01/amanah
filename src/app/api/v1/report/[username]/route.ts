import { ApiError, handlePublic } from "@/lib/api/errors";
import { getReport, usernameSchema } from "@/lib/api/public";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { hostUrl } from "@/lib/site";
import { PaymentRefused, takePayment } from "@/lib/x402/pay";
import { fromHeader, paymentRequired, toHeader } from "@/lib/x402/terms";

export const maxDuration = 60;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE",
  "cache-control": "no-store",
};

/** The long version of a record, for 0.01 Pi. No account and no key: see x402. */
export const GET = handlePublic(
  async (request: Request, ctx: RouteContext<"/api/v1/report/[username]">) => {
    await enforceLimit(`v1-report:${clientIp(request)}`, 60, 60);
    const username = usernameSchema.parse((await ctx.params).username).toLowerCase();
    const resource = `report:${username}`;
    const ask = (reason: string) => {
      const required = paymentRequired(`${hostUrl()}/api/v1/report/${username}`, reason);
      if (!required) throw new ApiError("not_configured", "agent_payments_closed");
      return Response.json(required, {
        status: 402,
        headers: { ...CORS, "payment-required": toHeader(required) },
      });
    };

    const db = await getDb();
    // Made first, so nobody pays for a name that doesn't exist or for our error.
    const report = await getReport(db, username);
    const payment = request.headers.get("payment-signature");
    if (!payment) return ask("payment_required");
    try {
      const receipt = await takePayment(db, fromHeader(payment), resource);
      return Response.json(report, {
        headers: { ...CORS, "payment-response": toHeader(receipt) },
      });
    } catch (error) {
      if (error instanceof PaymentRefused) return ask(error.reason);
      throw error;
    }
  },
);

export const OPTIONS = () =>
  new Response(null, {
    status: 204,
    headers: { ...CORS, "access-control-allow-headers": "PAYMENT-SIGNATURE" },
  });
