import { useId } from 'react';

type MarkProps = {
  className?: string;
  title?: string;
};

export function Mark({ className, title }: MarkProps) {
  const maskId = `elvett-mark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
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
      <defs>
        <mask id={maskId}>
          <rect width="108" height="108" fill="black" />
          <circle cx="54" cy="54" r="35" fill="white" />
          <rect x="38" y="34" width="7.5" height="40" rx="3.75" fill="black" />
          <rect x="38" y="34" width="30" height="7.5" rx="3.75" fill="black" />
          <rect x="38" y="50.5" width="18" height="7" rx="3.5" fill="black" />
          <rect x="38" y="66.5" width="30" height="7.5" rx="3.75" fill="black" />
          <circle cx="69" cy="54" r="6.2" fill="black" />
        </mask>
      </defs>
      <rect width="108" height="108" fill="currentColor" mask={`url(#${maskId})`} />
      <circle cx="69" cy="54" r="4.6" fill="#c08a60" />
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
      <path
        d="M58 56.5V83.5M58 56.5H82M58 70H72.5M58 83.5H82"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="81" cy="70" r="2.4" fill="currentColor" />
      <text fill="currentColor" fontSize="9.4" fontFamily="Manrope Variable, Manrope, sans-serif" fontWeight="600" letterSpacing="2.2">
        <textPath href="#seal-ring" startOffset="2%">ELVETT · PREVIEW RELEASE · ELVETT · ANDROID ·</textPath>
      </text>
    </svg>
  );
}
