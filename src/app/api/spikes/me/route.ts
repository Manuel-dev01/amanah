import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { piGetAsUser } from "@/lib/pi/platform";
import { guardSpikes } from "@/lib/spikes/server";

const Body = z.object({ accessToken: z.string().min(1).max(4000) });
const PATHS = ["/me", "/user_migrated_wallets", "/user_wallets"];

/** S2: what Pi's servers say about this person, which a phone can't fake. */
export const POST = handle(async (request: Request) => {
  await guardSpikes(request);
  const { accessToken } = await readJson(request, Body);
  const answers = await Promise.all(
    PATHS.map((path) =>
      piGetAsUser(path, accessToken).catch((error: Error) => ({ status: 0, body: error.message })),
    ),
  );
  return Response.json(Object.fromEntries(PATHS.map((path, i) => [path, answers[i]])));
});
