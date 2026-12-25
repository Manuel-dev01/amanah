import { network } from "@/lib/pi/network";
import type { AnchoredRecord, TrustProof } from "@/lib/trust/anchor";
import { leafOf, rootFrom, toHex } from "@/lib/trust/merkle";

/**
 * Checks a record against Pi's blockchain, on the reader's own phone: the
 * fingerprint comes from Pi's server, not from ours. The few bytes that takes
 * are written by hand, because the usual library is bigger than this app.
 */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The 32 bytes behind an address such as "CDG6…". */
function addressBytes(address: string): Uint8Array {
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const letter of address) {
    value = ((value << 5) | ALPHABET.indexOf(letter)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes.slice(1, 33));
}

const u32 = (value: number) => [value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255];
const symbol = (text: string) => {
  const letters = [...text].map((letter) => letter.charCodeAt(0));
  const padding = Array<number>((4 - (letters.length % 4)) % 4).fill(0);
  return [...u32(15), ...u32(letters.length), ...letters, ...padding];
};

/** Names one fingerprint in the contract's storage, the way Pi's server wants it. */
export function anchorKey(contract: string, number: number): string {
  const bytes = [
    ...u32(6), // contract data
    ...u32(1), // of a contract
    ...addressBytes(contract),
    ...u32(16), // a list
    ...u32(1),
    ...u32(2), // of two: "Anchor" and its number
    ...symbol("Anchor"),
    ...u32(3),
    ...u32(number),
    ...u32(1), // kept for good
  ];
  return btoa(String.fromCharCode(...bytes));
}

/** Finds the fingerprint in the stored entry. */
export function rootIn(entry: string): string | null {
  const hex = toHex(Uint8Array.from(atob(entry), (letter) => letter.charCodeAt(0)));
  const label = toHex(Uint8Array.from([...symbol("root"), ...u32(13), ...u32(32)]));
  const at = hex.indexOf(label);
  const root = at < 0 ? "" : hex.slice(at + label.length, at + label.length + 64);
  return root.length === 64 ? root : null;
}

async function rootOnChain(contract: string, number: number): Promise<string | null> {
  if (!network.rpcUrl) return null;
  const response = await fetch(network.rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getLedgerEntries",
      params: { keys: [anchorKey(contract, number)] },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const answer = (await response.json()) as { result?: { entries?: { xdr: string }[] } };
  if (!answer.result) throw new Error("Pi's server didn't answer");
  const entry = answer.result.entries?.[0];
  return entry ? rootIn(entry.xdr) : null;
}

export interface CheckedRecord {
  /** Whether the blockchain has exactly this record. */
  matches: boolean;
  record: AnchoredRecord;
  savedAt: string;
}

export async function checkRecord(username: string): Promise<CheckedRecord | null> {
  const response = await fetch(`/api/v1/proof/${encodeURIComponent(username)}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Proof ${response.status}`);
  const proof = (await response.json()) as TrustProof;
  const [root, worked] = await Promise.all([
    rootOnChain(proof.contract, proof.number),
    leafOf(proof.record, proof.salt).then((leaf) => rootFrom(leaf, proof.path)),
  ]);
  const record = JSON.parse(proof.record) as AnchoredRecord;
  const theirs = record.username.toLowerCase() === username.toLowerCase();
  return { matches: root !== null && root === worked && theirs, record, savedAt: proof.savedAt };
}
