/**
 * The tree behind each day's fingerprint. Runs on the server, which builds it,
 * and on people's phones, which check it, so it only uses what both have. The
 * contract in contracts/trust-anchor does the same sums.
 */
type Bytes = Uint8Array<ArrayBuffer>;

export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex: string): Bytes =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

async function sha256(...parts: Uint8Array[]): Promise<Bytes> {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
}

const LEAF = Uint8Array.of(0);
/** Keeps a branch from ever being mistaken for a leaf. */
const BRANCH = Uint8Array.of(1);

export async function leafOf(record: string, salt: string): Promise<string> {
  return toHex(await sha256(LEAF, fromHex(salt), new TextEncoder().encode(record)));
}

const join = async (a: string, b: string) => {
  const [low, high] = a < b ? [a, b] : [b, a];
  return toHex(await sha256(BRANCH, fromHex(low), fromHex(high)));
};

/** The root of the tree, and for every leaf the way up to it. */
export async function buildTree(leaves: string[]): Promise<{ root: string; paths: string[][] }> {
  if (leaves.length === 0) throw new Error("a tree needs at least one record");
  const paths: string[][] = leaves.map(() => []);
  const at = leaves.map((_, i) => i);
  let level = leaves;
  while (level.length > 1) {
    paths.forEach((path, leaf) => {
      const other = level[at[leaf] ^ 1];
      // The last one of an odd number goes up by itself.
      if (other !== undefined) path.push(other);
      at[leaf] >>= 1;
    });
    const next: Promise<string>[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? join(level[i], level[i + 1]) : Promise.resolve(level[i]));
    }
    level = await Promise.all(next);
  }
  return { root: level[0], paths };
}

export async function rootFrom(leaf: string, path: string[]): Promise<string> {
  let node = leaf;
  for (const other of path) node = await join(node, other);
  return node;
}
