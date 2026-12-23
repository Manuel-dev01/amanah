import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import { ApiError } from "./errors";

const { apiKeys } = schema;
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export async function createApiKey(db: Db, name: string): Promise<string> {
  const key = `amn_${randomBytes(24).toString("base64url")}`;
  await db.insert(apiKeys).values({ name, keyHash: hash(key) });
  return key;
}

export async function requireApiKey(db: Db, request: Request): Promise<{ id: string }> {
  const token = /^Bearer (amn_[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new ApiError("unauthorized", "api_key_required");
  const [row] = await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.keyHash, hash(token)), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  if (!row) throw new ApiError("unauthorized", "api_key_invalid");
  return row;
}
