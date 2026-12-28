import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { createIntent, INTENT_TTL_MS, keepForLink, LINK_TTL_MS } from "@/lib/intents/service";
import { createListing } from "@/lib/listings/service";

let db: Db;
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getDb: async () => db,
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../messages/en.json")).default;
  return {
    getTranslations: async ({ namespace }: { namespace: "Meta" }) =>
      createTranslator({ locale: "en", messages, namespace }),
  };
});
const { GET } = await import("@/app/pinet/meta/route");
const { loadItem } = await import("@/lib/link-previews");

/** What a chat shows for a link, as Pi asks us for it. */
async function shown(path: string) {
  const url = `https://x.test/pinet/meta?pathname=${encodeURIComponent(path)}`;
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  const body = await response.json();
  return { ...body, picture: new URL(body.openGraph.images[0].url).pathname };
}

let ada: User;
let shy: User;
async function addUser(username: string, recordPublicAt: Date | null): Promise<User> {
  const [user] = await db
    .insert(schema.users)
    .values({
      piUid: `uid-${username}`,
      username,
      walletAddress: `G${username.toUpperCase()}`,
      verifiedAt: new Date(),
      recordPublicAt,
    })
    .returning();
  return user;
}

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users cascade`);
  ada = await addUser("ada", new Date());
  shy = await addUser("shy", null);
});

describe("what a link shows in a chat", () => {
  it("shows a public record's own card", async () => {
    const link = await shown("/ko/u/ada?from=chat");
    expect(link.title).toContain("ada");
    expect(link.picture).toBe("/api/card/ada");
    expect(link.twitter.images[0]).toBe(link.openGraph.images[0].url);
  });

  it("gives away nothing of a private record", async () => {
    const link = await shown("/u/shy");
    expect(link.picture).toBe("/api/picture");
    expect(link.description).not.toMatch(/\d/);
  });

  it("answers any other address with the general picture", async () => {
    for (const path of [
      "",
      "/",
      "/en",
      "/u",
      "/u/nobody",
      "/l/not-an-id",
      "/%E0%A4%A",
      "/a/b/c/d",
    ]) {
      expect((await shown(path)).picture, path).toBe("/api/picture");
    }
  });

  it("names the amount and the seller of a request", async () => {
    const intent = await createIntent(db, ada, { amount: "18.5" });
    expect((await shown(`/i/${intent.id}`)).title).toMatch(/Pay ada 18\.5\d* Pi/);
    const hidden = await createIntent(db, shy, { amount: "2" });
    expect((await shown(`/i/${hidden.id}`)).picture).toBe("/api/picture");
  });
});

describe("the page of one item", () => {
  async function add(seller: User) {
    const id = randomUUID();
    await createListing(db, seller, { id, title: "Clay pot", description: "", price: "4" });
    return { id };
  }

  it("shows an item with its picture", async () => {
    const { id } = await add(ada);
    const link = await shown(`/l/${id}`);
    expect(link.title).toContain("Clay pot, 4 Pi");
    expect(link.picture).toBe(`/api/post/${id}`);
  });

  it("shows nothing that was reported, removed or belongs to a private record", async () => {
    const [own, reported, gone] = [await add(shy), await add(ada), await add(ada)];
    await db
      .update(schema.listings)
      .set({ hiddenAt: new Date() })
      .where(eq(schema.listings.id, reported.id));
    await db.delete(schema.listings).where(eq(schema.listings.id, gone.id));
    for (const { id } of [own, reported, gone]) {
      expect(await loadItem(id)).toBeNull();
      expect((await shown(`/l/${id}`)).picture).toBe("/api/picture");
    }
  });
});

describe("a request sent as a link", () => {
  const NOW = new Date("2026-12-28T10:00:00Z");
  const after = (ms: number) => new Date(NOW.getTime() + ms);

  it("lasts for days, for its own seller only", async () => {
    const intent = await createIntent(db, ada, { amount: "3" }, NOW);
    expect(intent.expiresAt).toEqual(after(INTENT_TTL_MS));
    await expect(keepForLink(db, intent, shy, NOW)).rejects.toThrow();
    expect((await keepForLink(db, intent, ada, NOW)).expiresAt).toEqual(after(LINK_TTL_MS));
  });

  it("doesn't bring back a request that ran out", async () => {
    const intent = await createIntent(db, ada, { amount: "3" }, NOW);
    const late = after(INTENT_TTL_MS + 1);
    expect((await keepForLink(db, intent, ada, late)).expiresAt).toEqual(intent.expiresAt);
  });
});
