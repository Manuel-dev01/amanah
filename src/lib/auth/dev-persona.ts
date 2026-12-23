/**
 * Local stand-in for Pi sign-in, so the signed-in screens can be built and
 * tested before a Pi app exists. It picks one of the seeded demo users.
 *
 * It takes a development build AND an explicit flag. A production build
 * ignores both, so it can never become a second way to sign in (Pi
 * Authentication is the only one the listing rules allow).
 */
export const DEV_PERSONA_HEADER = "x-amanah-dev-persona";

export function devPersonasEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_PERSONAS === "1";
}
