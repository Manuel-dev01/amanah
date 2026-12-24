import { handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { inviteStatus } from "@/lib/invites/service";

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  return Response.json(await inviteStatus(await getDb(), viewer));
});
