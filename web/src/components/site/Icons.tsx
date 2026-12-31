import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 20, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...rest,
  };
}

export function SearchIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4.5 4.5" />
    </svg>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function ChevronRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function ChevronLeft(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m15 6-6 6 6 6" />
    </svg>
  );
}

export function ChevronDown(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 20h14" />
    </svg>
  );
}

export function StarIcon({ filled = true, ...props }: IconProps & { filled?: boolean }) {
  return (
    <svg width={props.size ?? 15} height={props.size ?? 15} viewBox="0 0 20 20" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={filled ? 0 : 1.5}>
      <path d="M10 2.6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.9l5-.7L10 2.6Z" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m5 12.5 4.2 4.2L19 7" />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 12h16m0 0-6-6m6 6-6 6" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

// Category line icons -------------------------------------------------------
export function CategoryIcon({ name, size = 24 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'productivity':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="3.5" />
          <path d="m8 12 2.5 2.5L16 9" />
        </svg>
      );
    case 'utilities':
    case 'tools':
      return (
        <svg {...common}>
          <path d="M14.5 6.5a4 4 0 0 0-5 5L5 16l2.7 2.7 4.8-4.8a4 4 0 0 0 5-5l-2.4 2.4-2.4-.7-.7-2.4 2.5-1.7Z" />
        </svg>
      );
    case 'entertainment':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="14" rx="3" />
          <path d="m10 9 5 3-5 3V9Z" />
        </svg>
      );
    case 'social':
      return (
        <svg {...common}>
          <circle cx="9" cy="9" r="3" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6.5a3 3 0 0 1 0 5.8M17 14a4.5 4.5 0 0 1 3.5 4.4" />
        </svg>
      );
    case 'education':
      return (
        <svg {...common}>
          <path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z" />
          <path d="M7 11v4.5c1.4 1.2 3 1.8 5 1.8s3.6-.6 5-1.8V11" />
        </svg>
      );
    case 'photography':
      return (
        <svg {...common}>
          <path d="M4 8h3l1.5-2h7L17 8h3v11H4V8Z" />
          <circle cx="12" cy="13.5" r="3.2" />
        </svg>
      );
    case 'lifestyle':
      return (
        <svg {...common}>
          <path d="M12 20s-7-4.3-7-10a4.2 4.2 0 0 1 7-3.1A4.2 4.2 0 0 1 19 10c0 5.7-7 10-7 10Z" />
        </svg>
      );
    case 'music':
      return (
        <svg {...common}>
          <path d="M9 17.5V6.2l9-2v11.3" />
          <circle cx="6.6" cy="17.7" r="2.4" />
          <circle cx="15.6" cy="15.5" r="2.4" />
        </svg>
      );
    case 'personalization':
      return (
        <svg {...common}>
          <path d="M4 7h8M17.5 7H20M4 17h2.5M12 17h8" />
          <circle cx="14.8" cy="7" r="2.2" />
          <circle cx="9.2" cy="17" r="2.2" />
        </svg>
      );
    case 'security':
      return (
        <svg {...common}>
          <path d="M12 3.2 5.2 6v5.1c0 4.3 2.7 7.6 6.8 9.7 4.1-2.1 6.8-5.4 6.8-9.7V6L12 3.2Z" />
          <path d="m9.2 11.9 2 2 3.8-4" />
        </svg>
      );
    case 'communication':
      return (
        <svg {...common}>
          <path d="M5.5 5h13A2.5 2.5 0 0 1 21 7.5v7A2.5 2.5 0 0 1 18.5 17H11l-4.5 3v-3H5.5A2.5 2.5 0 0 1 3 14.5v-7A2.5 2.5 0 0 1 5.5 5Z" />
          <path d="M8 10.5h8M8 13.5h5" />
        </svg>
      );
    case 'games':
      return (
        <svg {...common}>
          <path d="M7.3 8.5h9.4a4.8 4.8 0 0 1 4.6 6.2l-.5 1.7a2.4 2.4 0 0 1-4.2.9l-1.8-2H9.2l-1.8 2a2.4 2.4 0 0 1-4.2-.9l-.5-1.7a4.8 4.8 0 0 1 4.6-6.2Z" />
          <path d="M8 11.2v3M6.5 12.7h3" />
          <circle cx="16" cy="12" r=".8" fill="currentColor" stroke="none" />
          <circle cx="17.8" cy="13.8" r=".8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'strategy':
      return (
        <svg {...common}>
          <path d="M6 21V3.8h10.5l-2.3 4.3 2.3 4.3H6" />
        </svg>
      );
    case 'board':
      return (
        <svg {...common}>
          <rect x="4.5" y="4.5" width="15" height="15" rx="4" />
          <circle cx="9" cy="9" r="1" fill="currentColor" stroke="none" />
          <circle cx="15" cy="15" r="1" fill="currentColor" stroke="none" />
          <circle cx="15" cy="9" r="1" fill="currentColor" stroke="none" />
          <circle cx="9" cy="15" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'action':
      return (
        <svg {...common}>
          <path d="M13 3 5 13h6l-1 8 8-10h-6l1-8Z" />
        </svg>
      );
    case 'adventure':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
        </svg>
      );
    case 'racing':
      return (
        <svg {...common}>
          <path d="M5 16a7 7 0 1 1 14 0" />
          <path d="M12 15l3-4M4 19h16" />
        </svg>
      );
    case 'puzzle':
      return (
        <svg {...common}>
          <path d="M9 4h4a1 1 0 0 1 1 1v2.2a1.8 1.8 0 1 0 0 3.6V13h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4v-2a1.8 1.8 0 1 0-3.6 0v2H6a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h1.5V10a1.8 1.8 0 1 1 0-3.6V5a1 1 0 0 1 1-1Z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect x="4" y="4" width="7" height="7" rx="2" />
          <rect x="13" y="4" width="7" height="7" rx="2" />
          <rect x="4" y="13" width="7" height="7" rx="2" />
          <rect x="13" y="13" width="7" height="7" rx="2" />
        </svg>
      );
  }
}

export function WorkflowIcon({ kind, size = 24 }: { kind: 'upload' | 'sliders' | 'hammer' | 'download'; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (kind === 'upload') {
    return (
      <svg {...common}>
        <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </svg>
    );
  }
  if (kind === 'sliders') {
    return (
      <svg {...common}>
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </svg>
    );
  }
  if (kind === 'hammer') {
    return (
      <svg {...common}>
        <path d="m13 7 4 4-8.5 8.5a2.1 2.1 0 0 1-3-3L13 7ZM12 4l2-2 6 6-2 2-2-2-4-4Z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" />
    </svg>
  );
}
