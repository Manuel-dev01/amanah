"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { ApiFailure } from "./api";

type ErrorKey = Parameters<ReturnType<typeof useTranslations<"Errors">>>[0];

/**
 * Turns any failure into a sentence the person can act on. The function stays
 * the same between renders, so effects can depend on it.
 */
export function useErrorText() {
  const t = useTranslations("Errors");
  return useCallback(
    (error: unknown): string => {
      const key = (error instanceof ApiFailure ? error.reason : "generic") as ErrorKey;
      return t.has(key) ? t(key) : t("generic");
    },
    [t],
  );
}
