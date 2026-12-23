/** Two people's dots joined by one ring: a trade both sides stand behind. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="3.5" />
      <circle
        cx="5.5"
        cy="16"
        r="5"
        fill="currentColor"
        stroke="var(--background)"
        strokeWidth="2"
      />
      <circle
        cx="26.5"
        cy="16"
        r="5"
        fill="currentColor"
        stroke="var(--background)"
        strokeWidth="2"
      />
    </svg>
  );
}
