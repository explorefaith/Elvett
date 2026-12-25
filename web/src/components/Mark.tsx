type MarkProps = {
  className?: string;
  title?: string;
};

export function Mark({ className, title }: MarkProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 108 108"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect x="25" y="25" width="58" height="58" rx="14" stroke="currentColor" strokeWidth="4" />
      <path
        d="M41 42H67M41 54H57.5M41 66H67"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      <circle cx="66" cy="54" r="3" fill="#b98156" />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 3v9m0 0 3.5-3.5M10 12 6.5 8.5M4 16h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArrowUpRight() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4 12 12 4m0 0H5.5M12 4v6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ReleaseSeal({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 140 140" fill="none" aria-hidden="true">
      <defs>
        <path id="seal-ring" d="M70,70 m-51,0 a51,51 0 1,1 102,0 a51,51 0 1,1 -102,0" />
      </defs>
      <circle cx="70" cy="70" r="65" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="70" cy="70" r="47" stroke="currentColor" strokeWidth="1.2" />
      <path d="M55 56h30M55 70h18M55 84h30" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="80" cy="70" r="2.4" fill="currentColor" />
      <text fill="currentColor" fontSize="9.4" fontFamily="Manrope Variable, Manrope, sans-serif" fontWeight="600" letterSpacing="2.2">
        <textPath href="#seal-ring" startOffset="2%">ELVETT · PREVIEW RELEASE · ELVETT · ANDROID ·</textPath>
      </text>
    </svg>
  );
}
