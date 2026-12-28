import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { Praise } from "@/lib/trust/praise";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const piAmount = (name: string) => numeric(name, { precision: 20, scale: 7 });

/** "busy" is a wallet with so many payments that we can't tell. */
export type Trail = "clear" | "returned" | "busy";
export interface OfferedPayment {
  txHash: string;
  from: string;
  amount: string;
  ledger: number | null;
  /** When it arrived, as ISO text. */
  at: string;
}

export const networkEnum = pgEnum("pi_network", ["testnet", "mainnet"]);
export const intentStatus = pgEnum("intent_status", ["open", "paid", "expired", "cancelled"]);
export const payPath = pgEnum("pay_path", ["A", "B"]);
export const ratingValue = pgEnum("rating_value", ["good", "problem"]);
export const disputeStatus = pgEnum("dispute_status", ["open", "reviewing", "resolved"]);
export const disputeResolution = pgEnum("dispute_resolution", [
  "for_opener",
  "against_opener",
  "mutual",
  "withdrawn",
]);
/** Fixed choices, because the reason is shown in public and must stay polite. */
export const disputeReason = pgEnum("dispute_reason", [
  "never_came",
  "late",
  "not_as_described",
  "other",
]);
export const buyerStage = pgEnum("buyer_stage", ["seen", "paying"]);
export const verdictEnum = pgEnum("scam_verdict", ["safe", "caution", "likely_scam"]);

export const users = pgTable(
  "users",
  {
    id: id(),
    /** App-scoped uid from Pi's /v2/me. Never shown publicly. */
    piUid: text("pi_uid").notNull().unique(),
    /**
     * Fingerprint of the uid. Stays after "Delete my data", so that someone who
     * comes back isn't drawn as a second buyer. Never shown.
     */
    personKey: text("person_key"),
    username: text("username").notNull(),
    verifiedAt: ts("verified_at"),
    walletAddress: text("wallet_address").unique(),
    /**
     * Where to send Pi, typed in by its owner. Not proven to be theirs, so it is
     * kept apart from `walletAddress` and may be the same for two people.
     */
    payoutAddress: text("payout_address"),
    /** First on-chain activity of the wallet, used to spot brand-new accounts. */
    walletFirstSeenAt: ts("wallet_first_seen_at"),
    locale: text("locale"),
    city: text("city"),
    proUntil: ts("pro_until"),
    /** When they chose to show their record to everyone. Null means they haven't. */
    recordPublicAt: ts("record_public_at"),
    /** When they let people count their record again and look payments up. Off by default. */
    checkableAt: ts("checkable_at"),
    /**
     * Pi gives a new uid to someone who takes back Amanah's permission and comes
     * again. This is the mark of the wallet they had. Until they link it once
     * more, nobody can be sure that it's the same person.
     */
    returnWallet: text("return_wallet"),
    /** Amanah's own people. Labelled, and never counted on any record. */
    isTeam: boolean("is_team").notNull().default(false),
    /** What to send through Pi's notifications. */
    notifyPayments: boolean("notify_payments").notNull().default(true),
    notifyProblems: boolean("notify_problems").notNull().default(true),
    createdAt: createdAt(),
    /** Set by "Delete my data": the row is anonymised, its trade edges stay. */
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    uniqueIndex("users_username_lower").on(sql`lower(${t.username})`),
    index("users_person").on(t.personKey),
  ],
);

/** One row per person and day, to see whether people come back. Nothing else. */
export const visits = pgTable(
  "visits",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Who brought whom. One inviter per person, set at their first sign-in. */
export const invites = pgTable(
  "invites",
  {
    inviteeId: uuid("invitee_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    /** When the invited person connected their first wallet. */
    connectedAt: ts("connected_at"),
    /** Whether the inviter got days of Pro for it. */
    rewarded: boolean("rewarded").notNull().default(false),
  },
  (t) => [index("invites_inviter").on(t.inviterId)],
);

/** Addresses under /s/. The newest is the current one, older ones keep working. */
export const shopAddresses = pgTable(
  "shop_addresses",
  {
    address: text("address").primaryKey(),
    /** Null once the owner has left. The address stays taken. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    chosenAt: ts("chosen_at").notNull(),
  },
  (t) => [index("shop_addresses_user").on(t.userId, t.chosenAt)],
);

/** Signed-in devices. Bearer tokens, since iOS drops cookies in Pi Browser's frame. */
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 of the token. The token itself is never stored. */
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: createdAt(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("sessions_user").on(t.userId), index("sessions_expiry").on(t.expiresAt)],
);

export const intents = pgTable(
  "intents",
  {
    /** Short random id, kept small so the QR code stays easy to scan. */
    id: text("id").primaryKey(),
    /** Goes on-chain as the memo `AMN-<shortCode>`. */
    shortCode: text("short_code").notNull().unique(),
    network: networkEnum("network").notNull(),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => users.id),
    /** Snapshot, so a later wallet change can't redirect or orphan a payment. */
    sellerWallet: text("seller_wallet").notNull(),
    amount: piAmount("amount").notNull(),
    /**
     * The same with a small uneven part, different for every request to this
     * wallet, so a payment without a memo still says what it is for. Null when
     * all the uneven parts were taken.
     */
    payAmount: piAmount("pay_amount"),
    /** The signed-in buyer who took this request on. The first one keeps it. */
    claimedBy: uuid("claimed_by").references(() => users.id),
    /** Where that buyer says they paid from, when nothing else matched. */
    payerAddress: text("payer_address"),
    /**
     * A payment that fits, from a wallet the buyer only typed in. Anyone can read
     * other people's payments on the blockchain, so the seller has to confirm it.
     */
    offered: jsonb("offered").$type<OfferedPayment>(),
    /** The payment the seller said isn't this buyer's. */
    offerRefused: text("offer_refused"),
    item: text("item"),
    status: intentStatus("status").notNull().default("open"),
    path: payPath("path"),
    /** What has arrived so far from one payer, while it's below the asked amount. */
    underpaidAmount: piAmount("underpaid_amount"),
    /** Only a hint for the seller's screen. The chain decides who paid. */
    buyerStage: buyerStage("buyer_stage"),
    buyerStageAt: ts("buyer_stage_at"),
    buyerId: uuid("buyer_id").references(() => users.id),
    createdVia: text("created_via").notNull().default("app"),
    /** Who made it in the app: the seller, or a buyer on the seller's page. */
    creatorId: uuid("creator_id").references(() => users.id),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("intents_seller").on(t.sellerId, t.createdAt),
    index("intents_wallet").on(t.sellerWallet, t.expiresAt),
    index("intents_status").on(t.status, t.expiresAt),
    index("intents_creator").on(t.creatorId, t.status),
  ],
);

export const trades = pgTable(
  "trades",
  {
    id: id(),
    intentId: text("intent_id")
      .notNull()
      .unique()
      .references(() => intents.id),
    network: networkEnum("network").notNull(),
    /** Whoever owns the paying wallet, or else whoever took the request on. */
    buyerId: uuid("buyer_id").references(() => users.id),
    buyerWallet: text("buyer_wallet").notNull(),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => users.id),
    amount: piAmount("amount").notNull(),
    txHash: text("tx_hash").notNull().unique(),
    ledger: integer("ledger"),
    memo: text("memo").notNull(),
    settledAt: ts("settled_at").notNull(),
    /** The buyer showed that the paying wallet is theirs. Also set when they link it later. */
    buyerLinked: boolean("both_verified").notNull(),
    /** Whether the Pi went back, as far as the blockchain shows. Null before the first look. */
    trail: text("trail").$type<Trail>(),
    /** The payment that brought it back. */
    trailTx: text("trail_tx"),
    trailCheckedAt: ts("trail_checked_at"),
    /** What the seller sends to give the Pi back: a little uneven, like a request. */
    giveBackAmount: piAmount("give_back_amount"),
    giveBackAskedAt: ts("give_back_asked_at"),
    /** Whether the buyer can still open the wallet they paid from. Null until they say. */
    giveBackOk: boolean("give_back_ok"),
    /** The payment that proves it. One payment can't stand for two trades. */
    givenBackTx: text("given_back_tx").unique(),
    givenBackAt: ts("given_back_at"),
    /** Set only while the buyer lets others look this payment up. Closes the envelope. */
    checkSalt: text("check_salt"),
  },
  (t) => [
    index("trades_seller").on(t.sellerId, t.settledAt),
    index("trades_buyer").on(t.buyerId, t.settledAt),
    index("trades_buyer_wallet").on(t.buyerWallet),
    index("trades_settled").on(t.settledAt),
  ],
);

export const ratings = pgTable(
  "ratings",
  {
    tradeId: uuid("trade_id")
      .notNull()
      .references(() => trades.id),
    raterId: uuid("rater_id")
      .notNull()
      .references(() => users.id),
    value: ratingValue("value").notNull(),
    note: text("note"),
    /** Up to two fixed phrases, never free text. */
    praise: text("praise").array().$type<Praise[]>(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tradeId, t.raterId] })],
);

export const disputes = pgTable("disputes", {
  id: id(),
  tradeId: uuid("trade_id")
    .notNull()
    .unique()
    .references(() => trades.id),
  openedBy: uuid("opened_by")
    .notNull()
    .references(() => users.id),
  status: disputeStatus("status").notNull().default("open"),
  reason: disputeReason("reason").notNull().default("other"),
  openerStatement: text("opener_statement").notNull(),
  responderStatement: text("responder_statement"),
  respondedAt: ts("responded_at"),
  /** Neutral summary by the AI mediator, one text per app language. */
  aiSummary: jsonb("ai_summary").$type<Record<string, string>>(),
  /** What the mediator suggests. Only final once both people accept it. */
  proposal: disputeResolution("proposal"),
  openerAccepts: boolean("opener_accepts"),
  responderAccepts: boolean("responder_accepts"),
  /** When someone asked for a fresh reading. Once per report. */
  secondLookAt: ts("second_look_at"),
  resolution: disputeResolution("resolution"),
  createdAt: createdAt(),
  resolvedAt: ts("resolved_at"),
});

export const trustScores = pgTable("trust_scores", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  score: real("score").notNull(),
  independentCounterparties: integer("independent_counterparties").notNull(),
  /** Buyers who said it arrived, but haven't linked the wallet they paid from. */
  unlinkedCounterparties: integer("unlinked_counterparties").notNull().default(0),
  /** Sales whose buyer has said how they went. */
  settledTrades: integer("settled_trades").notNull(),
  /** Paid, and the buyer hasn't said yet whether it arrived. */
  unconfirmed: integer("unconfirmed").notNull().default(0),
  cities: integer("cities").notNull(),
  daysActive: integer("days_active").notNull(),
  /** Different buyers with a problem. */
  problems: integer("problems").notNull(),
  problemsGivenBack: integer("problems_given_back").notNull().default(0),
  /** Sales that arrived but add no buyer: too small, or the Pi went back. */
  smallSales: integer("small_sales").notNull().default(0),
  returnedSales: integer("returned_sales").notNull().default(0),
  /** Paid more than a month ago, and the buyer never said anything. */
  unanswered: integer("unanswered").notNull().default(0),
  /** How many different buyers picked each phrase. */
  praise: jsonb("praise").$type<Partial<Record<Praise, number>>>().notNull().default({}),
  /** Steps in lib/trust/sizes.ts, never the sums themselves. */
  usualSize: integer("usual_size"),
  largestSize: integer("largest_size"),
  explanation: text("explanation").notNull(),
  /** Trust engine v2: percentile (0 to 100) in the trade graph. Null if unranked. */
  networkRank: real("network_rank"),
  /** Admin-only. Never returned by a public endpoint. */
  flags: jsonb("flags").$type<{ code: string; reason: string }[]>().notNull(),
  computedAt: ts("computed_at").notNull(),
});

/** Each fingerprint of all records that was saved on Pi's blockchain. */
export const trustAnchors = pgTable(
  "trust_anchors",
  {
    id: id(),
    contractId: text("contract_id").notNull(),
    /** Its number in the contract. */
    number: integer("number").notNull(),
    root: text("root").notNull(),
    people: integer("people").notNull(),
    txid: text("txid").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("trust_anchors_number").on(t.contractId, t.number)],
);

/** What anyone needs to check one person's record against the newest fingerprint. */
export const trustProofs = pgTable("trust_proofs", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  anchorId: uuid("anchor_id")
    .notNull()
    .references(() => trustAnchors.id),
  /** The record exactly as it was fingerprinted. */
  record: text("record").notNull(),
  /** Random, so a deleted record can't be guessed back from its fingerprint. */
  salt: text("salt").notNull(),
  path: jsonb("path").$type<string[]>().notNull(),
});

export const scamChecks = pgTable(
  "scam_checks",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id),
    /** Hash of the content, language and counterparty. The content is never stored. */
    contentHash: text("content_hash").notNull(),
    verdict: verdictEnum("verdict").notNull(),
    reasons: jsonb("reasons").$type<string[]>().notNull(),
    /** Codes of known tricks, for the public weekly totals. */
    tricks: jsonb("tricks").$type<string[]>().notNull().default([]),
    nextStep: text("next_step").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("scam_checks_hash").on(t.contentHash, t.createdAt),
    index("scam_checks_user").on(t.userId, t.createdAt),
  ],
);

export const proPayments = pgTable("pro_payments", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  piPaymentId: text("pi_payment_id").notNull().unique(),
  amount: piAmount("amount").notNull(),
  /** "started", "granted", or "abandoned" when nothing was ever paid. */
  status: text("status").notNull(),
  network: networkEnum("network").notNull(),
  txid: text("txid"),
  createdAt: createdAt(),
});

/** The 0.01 Pi someone pays to show that a wallet is theirs. */
export const walletLinks = pgTable(
  "wallet_links",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    piPaymentId: text("pi_payment_id").notNull().unique(),
    amount: piAmount("amount").notNull(),
    network: networkEnum("network").notNull(),
    txid: text("txid"),
    createdAt: createdAt(),
    /** Set once the paying wallet became this person's wallet. */
    linkedAt: ts("linked_at"),
  },
  (t) => [index("wallet_links_user").on(t.userId)],
);

/** What the blockchain last said about someone's Pro that renews by itself. */
export const proRenewals = pgTable("pro_renewals", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  wallet: text("wallet").notNull(),
  /** Its number in Pi's subscription contract. */
  subId: text("sub_id").notNull(),
  autoRenew: boolean("auto_renew").notNull(),
  endsAt: ts("ends_at").notNull(),
  /** How many more months this person has approved. */
  monthsLeft: integer("months_left").notNull(),
  /** An approval runs out after 180 days, whatever is left of it. */
  approvedUntil: ts("approved_until").notNull(),
  checkedAt: ts("checked_at").notNull(),
});

/** Payments from AI agents for one answer each (x402). */
export const agentPayments = pgTable("agent_payments", {
  /** The transaction's hash, so one payment can never buy two things. */
  txHash: text("tx_hash").primaryKey(),
  payer: text("payer").notNull(),
  resource: text("resource").notNull(),
  amount: piAmount("amount").notNull(),
  network: networkEnum("network").notNull(),
  status: text("status").$type<"sending" | "settled" | "failed">().notNull(),
  createdAt: createdAt(),
  settledAt: ts("settled_at"),
});

/** Counters behind limits that must hold on every server at once. */
export const rateLimits = pgTable("rate_limits", {
  /** SHA-256, because the plain key can contain an IP address. */
  keyHash: text("key_hash").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, string>>().notNull(),
    createdAt: createdAt(),
    /** Null until Pi's notification API accepts it. */
    sentAt: ts("sent_at"),
  },
  (t) => [index("notifications_unsent").on(t.sentAt, t.createdAt)],
);

export const listings = pgTable(
  "listings",
  {
    id: id(),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    description: text("description").notNull(),
    price: piAmount("price").notNull(),
    /** A small JPEG, base64. Kept here to avoid a second storage service. */
    photo: text("photo"),
    /** Taken off the public page after several reports, until someone has looked. */
    hiddenAt: ts("hidden_at"),
    createdAt: createdAt(),
  },
  (t) => [index("listings_seller").on(t.sellerId, t.createdAt)],
);

export const listingReportReason = pgEnum("listing_report_reason", [
  "banned",
  "scam",
  "misleading",
  "offensive",
]);

export const listingReports = pgTable(
  "listing_reports",
  {
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: listingReportReason("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.reporterId] })],
);

export const apiKeys = pgTable("api_keys", {
  id: id(),
  name: text("name").notNull(),
  /** SHA-256 of the key. The key itself is shown once and never stored. */
  keyHash: text("key_hash").notNull().unique(),
  createdAt: createdAt(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

export const spikeLogs = pgTable("spike_logs", {
  id: id(),
  runId: text("run_id").notNull(),
  spike: text("spike").notNull(),
  step: text("step").notNull(),
  outcome: text("outcome").notNull(),
  durationMs: integer("duration_ms").notNull(),
  network: networkEnum("network").notNull(),
  device: text("device").notNull(),
  detail: jsonb("detail").notNull(),
  createdAt: createdAt(),
});

export type User = typeof users.$inferSelect;
export type Intent = typeof intents.$inferSelect;
export type DisputeReason = (typeof disputeReason.enumValues)[number];
export type Trade = typeof trades.$inferSelect;
export type TrustScore = typeof trustScores.$inferSelect;
