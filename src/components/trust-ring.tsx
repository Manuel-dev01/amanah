import { ringDots } from "@/lib/trust/ring";

/**
 * A person's trading record as a picture: one dot per different verified
 * person who paid them, circling their initial.
 */
export function TrustRing({
  username,
  people,
  label,
  className,
  animateLast = false,
}: {
  username: string;
  people: number;
  label: string;
  className?: string;
  animateLast?: boolean;
}) {
  const { dots, tracks } = ringDots(people);
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={label} className={className}>
      {tracks.map((r) => (
        <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#cddad4" strokeWidth="1" />
      ))}
      {dots.map((dot, i) => (
        <circle
          key={i}
          cx={dot.x}
          cy={dot.y}
          r={dot.r}
          fill="#0a5c43"
          className={animateLast && i === dots.length - 1 ? "trust-dot-new" : undefined}
        />
      ))}
      <circle cx="100" cy="100" r="34" fill="#dcede5" />
      <text
        x="100"
        y="101"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="32"
        fontWeight="800"
        fill="#0a4533"
      >
        {username.charAt(0).toUpperCase()}
      </text>
    </svg>
  );
}
