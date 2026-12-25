import { useTranslations } from "next-intl";

/**
 * The big amount on a payment. A long one gets smaller instead of running off
 * the screen or breaking in two, where it could be misread.
 */
export function PiAmount({ amount }: { amount: string }) {
  const t = useTranslations("Common");
  const text = t("pi", { amount });
  return (
    <p
      className="display text-4xl whitespace-nowrap"
      style={{
        fontSize: `min(2.25rem, calc((100vw - 4.25rem) / ${(text.length * 0.64).toFixed(2)}))`,
      }}
    >
      {text}
    </p>
  );
}
