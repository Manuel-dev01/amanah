"use client";

import { useTranslations } from "next-intl";
import { ApiFailure } from "./api";

type ErrorKey = Parameters<ReturnType<typeof useTranslations<"Errors">>>[0];

/** Turns any failure into a sentence the person can act on. */
export function useErrorText() {
  const t = useTranslations("Errors");
  return (error: unknown): string => {
    const key = (error instanceof ApiFailure ? error.reason : "generic") as ErrorKey;
    return t.has(key) ? t(key) : t("generic");
  };
}
