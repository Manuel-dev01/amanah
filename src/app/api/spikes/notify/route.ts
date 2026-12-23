import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { piGetAsUser, sendNotifications } from "@/lib/pi/platform";
import { guardSpikes } from "@/lib/spikes/server";

const Body = z.object({ accessToken: z.string().min(1).max(4000) });

/** S4: notifies only the person holding the token, never an arbitrary uid. */
export const POST = handle(async (request: Request) => {
  await guardSpikes(request);
  const { accessToken } = await readJson(request, Body);
  const me = await piGetAsUser("/me", accessToken);
  const user = z.object({ uid: z.string() }).safeParse(me.body);
  if (me.status !== 200 || !user.success) throw new ApiError("unauthorized", "pi_token_rejected");
  const sentAt = new Date().toISOString();
  const delivered = await sendNotifications([
    {
      user_uid: user.data.uid,
      title: "Amanah test",
      body: `Notification test sent at ${sentAt.slice(11, 19)} UTC`,
      subroute: "/spikes",
    },
  ]);
  return Response.json({ sentAt, accepted: delivered.includes(user.data.uid) });
});
