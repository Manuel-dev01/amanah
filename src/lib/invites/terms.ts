/** What both people get once the invited one connects a wallet. */
export const INVITE_DAYS = 7;
/** Rewards stop here, so nobody opens accounts just to collect days. */
export const MAX_REWARDS = 10;

export interface InviteStatus {
  joined: number;
  connected: number;
  /** Days of Pro this person earned by inviting. */
  days: number;
}
