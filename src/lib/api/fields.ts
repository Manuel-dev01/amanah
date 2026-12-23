import { z } from "zod";

/** A small JPEG from the browser, checked by its first bytes, not its label. */
export const jpeg = (maxBase64: number) =>
  z
    .string()
    .max(maxBase64)
    .refine((data) => /^[A-Za-z0-9+/]+=*$/.test(data) && data.startsWith("/9j/"));
