/** The blue verified seal shown next to a verified developer's name. */
export function VerifiedSeal({ size = 14, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      className={`as-seal ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label="Verified developer"
    >
      <title>Verified developer</title>
      <path
        d="M12 1.8 14.5 3.9l3.2-.2 1.1 3 2.8 1.7-.6 3.1.6 3.1-2.8 1.7-1.1 3-3.2-.2L12 22.2l-2.5-2.1-3.2.2-1.1-3-2.8-1.7.6-3.1-.6-3.1 2.8-1.7 1.1-3 3.2.2L12 1.8Z"
        fill="currentColor"
      />
      <path d="m8.2 11.6 2.6 2.6 5-5.1" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
