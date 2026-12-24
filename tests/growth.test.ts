import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { startSession } from "@/lib/auth/session";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { inviteStatus, rewardInvite } from "@/lib/invites/service";
import { INVITE_DAYS, MAX_REWARDS } from "@/lib/invites/terms";
import { isPro } from "@/lib/payments/pro";
import { addressProblem } from "@/lib/shops/address";
import { chooseAddress, shopAddress, usernameAt } from "@/lib/shops/service";
import { publicTrust } from "@/lib/trust/service";
import { deleteUser } from "@/lib/users/service";

const NOW = new Date("2026-12-24T10:00:00Z");
const DAY = 86_400_000;
const later = (days: number) => new Date(NOW.getTime() + days * DAY);

let db: Db;
let ada: User;
const load = async (user: User) =>
  (await db.select().from(schema.users).where(eq(schema.users.id, user.id)))[0];
const join = async (username: string, invitedBy?: string, uid = `uid-${username}`) =>
  (
    await startSession(
      db,
      { uid, username, preferredLanguage: null, wallets: null, migratedWallets: null },
      "en",
      NOW,
      invitedBy,
    )
  ).user;

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users, shop_addresses cascade`);
  ada = await join("ada");
});

describe("invites", () => {
  it("give both people Pro once the invited one connects a wallet, and only once", async () => {
    const before = await publicTrust(db, ada);
    const bola = await join("bola", "ADA");
    expect(await inviteStatus(db, ada)).toEqual({ joined: 1, connected: 0, days: 0 });
    await rewardInvite(db, bola.id, NOW);
    await rewardInvite(db, bola.id, later(1));
    for (const person of [ada, bola]) {
      expect((await load(person)).proUntil).toEqual(later(INVITE_DAYS));
    }
    expect(await inviteStatus(db, ada)).toEqual({ joined: 1, connected: 1, days: INVITE_DAYS });
    expect(await publicTrust(db, ada)).toEqual(before);
  });

  it("add to Pro someone already has", async () => {
    await db
      .update(schema.users)
      .set({ proUntil: later(20) })
      .where(eq(schema.users.id, ada.id));
    await rewardInvite(db, (await join("bola", "ada")).id, NOW);
    expect((await load(ada)).proUntil).toEqual(later(20 + INVITE_DAYS));
  });

  it("count only for new people, and only with a real inviter who isn't themselves", async () => {
    await join("ada", "bola");
    await join("bola", "nobody");
    await join("bola", "ada");
    await join("chi", "chi");
    expect(await db.select().from(schema.invites)).toHaveLength(0);
  });

  it(`stop paying the inviter after ${MAX_REWARDS}, never the invited person`, async () => {
    const people = [];
    for (let i = 0; i <= MAX_REWARDS; i++) people.push(await join(`friend${i}`, "ada"));
    for (const { id } of people) await rewardInvite(db, id, NOW);
    expect(await inviteStatus(db, ada)).toEqual({
      joined: MAX_REWARDS + 1,
      connected: MAX_REWARDS + 1,
      days: MAX_REWARDS * INVITE_DAYS,
    });
    expect((await load(ada)).proUntil).toEqual(later(MAX_REWARDS * INVITE_DAYS));
    expect(isPro(await load(people[MAX_REWARDS]), NOW)).toBe(true);
  });
});

describe("a shop address", () => {
  beforeEach(async () => {
    await db.update(schema.users).set({ proUntil: later(90) });
    ada = await load(ada);
  });

  it.each(["ada-fabrics", "pizza-hub", "shoes4you", "abc"])("can be %s", (address) => {
    expect(addressProblem(address)).toBeNull();
  });
  it.each(["ab", "-ada", "ada-", "ada--x", "ada_x", "ädä", "a".repeat(31), "ada/x"])(
    "can't be spelled %s",
    (address) => expect(addressProblem(address)).toBe("address_invalid"),
  );
  it.each([
    "amanah-help",
    "amanah",
    "0fficial-shop",
    "pi-support",
    "p1-shop",
    "piwa11et",
    "my-wallet",
  ])("can't pass for an official one: %s", (address) =>
    expect(addressProblem(address)).toBe("address_reserved"),
  );

  it("needs Pro, leads to its owner, and keeps leading there afterwards", async () => {
    await expect(chooseAddress(db, { ...ada, proUntil: null }, "ada-fabrics", NOW)).rejects.toThrow(
      "pro_required",
    );
    await chooseAddress(db, ada, " Ada-Fabrics ", NOW);
    expect(await usernameAt(db, "ada-fabrics")).toBe("ada");
    await db.update(schema.users).set({ proUntil: null });
    expect(await usernameAt(db, "ADA-fabrics")).toBe("ada");
  });

  it("changes at most every 30 days, and the old one still works", async () => {
    await chooseAddress(db, ada, "ada-fabrics", NOW);
    await expect(chooseAddress(db, ada, "ada-cloth", later(29))).rejects.toThrow(
      "address_too_soon",
    );
    await chooseAddress(db, ada, "ada-cloth", later(30));
    expect(await usernameAt(db, "ada-fabrics")).toBe("ada");
    expect((await shopAddress(db, ada, later(31)))?.address).toBe("ada-cloth");
    await chooseAddress(db, ada, "ada-fabrics", later(60));
    expect((await shopAddress(db, ada, later(61)))?.address).toBe("ada-fabrics");
  });

  it("can't be someone else's, their Pi name or a look-alike of it", async () => {
    const eve = { ...(await join("eve")), proUntil: later(90) };
    await join("Mama_Lola10");
    await chooseAddress(db, ada, "ada-fabrics", NOW);
    for (const address of ["ada-fabrics", "mama-lola10", "mama-lolalo", "mamal0la1o"]) {
      await expect(chooseAddress(db, eve, address, NOW), address).rejects.toThrow("address_taken");
    }
    await chooseAddress(db, eve, "eve", NOW);
  });

  it("is never given to anyone else, not even after its owner deletes everything", async () => {
    await chooseAddress(db, ada, "ada-fabrics", NOW);
    await deleteUser(db, ada, NOW);
    expect(await usernameAt(db, "ada-fabrics")).toBeNull();
    expect(JSON.stringify(await db.select().from(schema.shopAddresses))).not.toContain("ada-f");
    const eve = { ...(await join("eve")), proUntil: later(90) };
    await expect(chooseAddress(db, eve, "ada-fabrics", NOW)).rejects.toThrow("address_taken");
  });
});
