/** Names that would let a shop pass for Pi, for us, or for an official. */
const RESERVED_WORDS = new Set(
  (
    "pi amanah official admin administrator support help helpdesk team core staff mod moderator " +
    "wallet verify verified verification security kyc bank escrow refund minepi pinet pinetwork"
  ).split(" "),
);
const RESERVED_PARTS = [
  "amanah",
  "minepi",
  "pinetwork",
  "picore",
  "piwallet",
  "pisupport",
  "official",
];
const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s" };

/** Reads l as i and 0 as o, the way a hurried buyer would. */
export const readAs = (text: string) =>
  text
    .toLowerCase()
    .replace(/[01345]/g, (char) => LOOKALIKES[char] ?? char)
    .replaceAll("l", "i");
/** The same, without anything that only separates words. */
export const plain = (text: string) => readAs(text).replace(/[^a-z0-9]/g, "");

export type AddressProblem = "address_invalid" | "address_reserved";

/** Checks the shape of a shop address, and that it can't pass for an official one. */
export function addressProblem(address: string): AddressProblem | null {
  if (!/^[a-z0-9](?:-?[a-z0-9]){2,29}$/.test(address)) return "address_invalid";
  const words = readAs(address).split("-");
  const reserved = [...RESERVED_WORDS].map(readAs);
  if (words.some((word) => reserved.includes(word))) return "address_reserved";
  if (RESERVED_PARTS.some((part) => plain(address).includes(readAs(part)))) {
    return "address_reserved";
  }
  return null;
}
