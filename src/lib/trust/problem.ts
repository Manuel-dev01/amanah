/** Where a reported problem stands, as anyone may see it. */
export type ProblemState =
  /** The buyer said so and wrote no report. */
  | "reported"
  /** Waiting for the seller's answer. */
  | "waiting"
  /** Both sides have written; not settled yet. */
  | "review"
  /** Settled in the buyer's favour. It stays on the record. */
  | "agreed";

interface TradeFeedback {
  buyerId: string | null;
  buyerRating: "good" | "problem" | null;
  dispute: {
    openedBy: string;
    status: "open" | "reviewing" | "resolved";
    resolution: "for_opener" | "against_opener" | "mutual" | "withdrawn" | null;
  } | null;
}

/**
 * Whether a sale counts as a problem on the seller's record, and why. The one
 * place that decides, so the score, the count and the words always agree.
 *
 * A buyer's report shows straight away. It comes off only when the buyer takes
 * it back, both people agree on that, or a person at Amanah decides it.
 */
export function problemState({
  buyerId,
  buyerRating,
  dispute,
}: TradeFeedback): ProblemState | null {
  const rated = buyerRating === "problem" ? "reported" : null;
  if (!dispute || dispute.resolution === "withdrawn") return rated;
  const byBuyer = dispute.openedBy === buyerId;
  if (dispute.status !== "resolved") {
    if (!byBuyer) return rated;
    return dispute.status === "open" ? "waiting" : "review";
  }
  if (dispute.resolution === "mutual") return null;
  return (dispute.resolution === "for_opener") === byBuyer ? "agreed" : null;
}
