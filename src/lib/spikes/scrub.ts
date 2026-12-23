/** Never let a credential reach the log, the screen or the copied report. */
const SECRET_KEY = /token|secret|authorization|passphrase|private|validation_?key/i;

/** Makes any SDK response safe and small enough to log as JSON. */
export function scrub(value: unknown, depth = 0): unknown {
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "string") {
    return value.length > 4000 ? `${value.slice(0, 4000)}… (${value.length} characters)` : value;
  }
  if (value === undefined) return "undefined";
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value !== "object") return `[${typeof value}]`;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, ...ownFields(value, depth) };
  }
  if (depth > 6) return "[nested too deep]";
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => scrub(item, depth + 1));
  return ownFields(value, depth);
}

function ownFields(value: object, depth: number) {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_KEY.test(key) ? "[hidden]" : scrub(item, depth + 1),
    ]),
  );
}
