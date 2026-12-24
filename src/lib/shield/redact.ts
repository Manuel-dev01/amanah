/**
 * People sometimes paste their own passphrase by accident. A run of 12 or more
 * short lower-case words with no everyday glue words is almost certainly one,
 * so it is removed before anything leaves the device or reaches the AI.
 */
const GLUE = new Set(
  (
    "a an the and or but for of to in on at by is are was were be been am i me my we us our you your he she it its they them " +
    "this that with from have has had not no yes so if as do does did will would can could please pay send sent buy sell " +
    "yang dan di ke dari ini itu saya kamu anda untuk dengan tidak ada akan bisa sudah " +
    "của và là có không cho tôi bạn này được với " +
    "ang mga para hindi ako ikaw siya kami kayo lang naman kung dito yung nang pero may po ito iyan ba " +
    "dey dem wey una wetin abeg don fit make go am"
  ).split(" "),
);

const RUN =
  /(?<![\p{L}\d])(?:(?:\d{1,2}[.)]\s*)?[a-z]{3,8}(?:[ \t,]+|\s*\n\s*)){11,}(?:\d{1,2}[.)]\s*)?[a-z]{3,8}(?![\p{L}\d])/gu;
const SECRET_KEY = /\bS[A-Z2-7]{55}\b/g;

export function redactSecrets(text: string): { text: string; redacted: boolean } {
  let redacted = false;
  const mark = () => {
    redacted = true;
    return "[removed: looked like a wallet passphrase]";
  };
  const cleaned = text.replace(SECRET_KEY, mark).replace(RUN, (run) => {
    const words = run.match(/[a-z]{3,8}/g) ?? [];
    const glue = words.filter((word) => GLUE.has(word)).length;
    return glue / words.length <= 0.1 ? mark() : run;
  });
  return { text: cleaned, redacted };
}
