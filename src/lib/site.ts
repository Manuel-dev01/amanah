/** Shown on the privacy page and the terms. */
export const CONTACT_EMAIL = "emmanuelolamiye@gmail.com";

const trim = (url: string) => url.replace(/\/$/, "");

/** Where this server answers: the API, and images other sites load. */
export function hostUrl(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return trim(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
}

/**
 * Public origin used in QR codes and shared links. On the live site this is the
 * pinet.com address Pi gave the app. It shows our pages in a frame, but does not
 * pass on the API.
 */
export function siteUrl(): string {
  return trim(process.env.NEXT_PUBLIC_SITE_URL || hostUrl());
}
