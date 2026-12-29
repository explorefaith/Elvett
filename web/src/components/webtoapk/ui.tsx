import type { ReactNode } from 'react';

export const GLYPHS: Record<string, ReactNode> = {
  upload: (
    <>
      <path d="M10 13.5V3.8m0 0L6.4 7.4M10 3.8l3.6 3.6" />
      <path d="M3.8 13.2v1.5a1.3 1.3 0 0 0 1.3 1.3h9.8a1.3 1.3 0 0 0 1.3-1.3v-1.5" />
    </>
  ),
  check: <path d="m4.2 10.4 3.6 3.6L16 5.8" />,
  alert: (
    <>
      <path d="M10 3.2 17 15.6H3L10 3.2Z" />
      <path d="M10 8v3.4M10 13.4v.2" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 9v4M10 6.8v.2" />
    </>
  ),
  download: (
    <>
      <path d="M10 3.5v9m0 0 3.5-3.5M10 12.5 6.5 9M4 16h12" />
    </>
  ),
  refresh: (
    <>
      <path d="M16 10a6 6 0 0 1-10.4 4.1M4 10a6 6 0 0 1 10.4-4.1" />
      <path d="M14.5 3v3h-3M5.5 17v-3h3" />
    </>
  ),
  trash: <path d="M4 6h12M8 6V4.2h4V6M6 6l.7 10h6.6L14 6" />,
  publish: (
    <>
      <path d="M10 13.5V5m0 0L6.6 8.4M10 5l3.4 3.4" />
      <path d="M4 14.2v1a1.3 1.3 0 0 0 1.3 1.3h9.4a1.3 1.3 0 0 0 1.3-1.3v-1" />
    </>
  ),
  history: (
    <>
      <path d="M4 10a6 6 0 1 0 1.8-4.3M4 4.2v3h3" />
      <path d="M10 6.8V10l2.2 1.4" />
    </>
  ),
  folder: <path d="M3 6.2A1.4 1.4 0 0 1 4.4 4.8h3.2l1.5 1.7h6.5A1.4 1.4 0 0 1 17 7.9v6.4a1.4 1.4 0 0 1-1.4 1.4H4.4A1.4 1.4 0 0 1 3 14.3V6.2Z" />,
  file: (
    <>
      <path d="M5.2 3.5h6l3.6 3.6v9.4H5.2V3.5Z" />
      <path d="M11 3.6v3.7h3.7" />
    </>
  ),
  code: <path d="m7 6.5-3.4 3.5L7 13.5M13 6.5l3.4 3.5-3.4 3.5M11.4 4.6 8.6 15.4" />,
  image: (
    <>
      <rect x="3.2" y="4" width="13.6" height="12" rx="2" />
      <circle cx="7.4" cy="8.2" r="1.3" />
      <path d="m4.5 14.2 3.8-3.6 2.6 2.4 2-1.8 2.6 2.8" />
    </>
  ),
  shield: <path d="M10 3.2 15.6 5v4.5c0 3.4-2.2 5.7-5.6 7.3-3.4-1.6-5.6-3.9-5.6-7.3V5L10 3.2Zm-2.3 6.8 1.7 1.7 3.2-3.4" />,
  settings: (
    <>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 3.4v1.5M10 15.1v1.5M3.4 10h1.5M15.1 10h1.5M5.3 5.3l1.1 1.1M13.6 13.6l1.1 1.1M14.7 5.3l-1.1 1.1M6.4 13.6l-1.1 1.1" />
    </>
  ),
  phone: (
    <>
      <rect x="5.6" y="2.8" width="8.8" height="14.4" rx="2" />
      <path d="M8.6 5h2.8M9.5 14.7h1" />
    </>
  ),
  external: (
    <>
      <path d="M8 4H4.8A1.3 1.3 0 0 0 3.5 5.3v9.4a1.3 1.3 0 0 0 1.3 1.3h9.4a1.3 1.3 0 0 0 1.3-1.3V12" />
      <path d="M10.5 3.5h6v6M16.5 3.5 9 11" />
    </>
  ),
  copy: (
    <>
      <rect x="7" y="6.5" width="9" height="9" rx="1.5" />
      <path d="M13 6.5V5.3A1.3 1.3 0 0 0 11.7 4H5.3A1.3 1.3 0 0 0 4 5.3v6.4A1.3 1.3 0 0 0 5.3 13H7" />
    </>
  ),
  log: (
    <>
      <path d="M4 5.2h12M4 10h12M4 14.8h8" />
    </>
  ),
  close: <path d="m5 5 10 10M15 5 5 15" />,
  plus: <path d="M10 4v12M4 10h12" />,
  back: <path d="M12 4.5 6.5 10l5.5 5.5" />,
  spark: (
    <>
      <path d="m10 2.8 1.7 4 4.3.6-3.1 3 .8 4.3L10 12.6 6.3 14.7l.8-4.3-3.1-3 4.3-.6L10 2.8Z" />
    </>
  ),
  layers: (
    <>
      <path d="m10 3.3 6.5 3.4L10 10.1 3.5 6.7 10 3.3Z" />
      <path d="m3.5 10 6.5 3.4 6.5-3.4M3.5 13.2 10 16.6l6.5-3.4" />
    </>
  ),
  clock: (
    <>
      <circle cx="10" cy="10" r="6.4" />
      <path d="M10 6.5V10l2.4 1.5" />
    </>
  ),
  arrowRight: <path d="M4 10h12m0 0-4.5-4.5M16 10l-4.5 4.5" />,
};

export function Glyph({ name, className = 'glyph' }: { name: string; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPHS[name] ?? GLYPHS.file}
    </svg>
  );
}

const STATUS_META: Record<string, { label: string; tone: string }> = {
  uploading: { label: 'Uploading', tone: 'wait' },
  queued: { label: 'Queued', tone: 'wait' },
  running: { label: 'Building', tone: 'wait' },
  succeeded: { label: 'Built', tone: 'live' },
  failed: { label: 'Failed', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'draft' },
  completed: { label: 'Build complete', tone: 'live' },
  published: { label: 'Published', tone: 'live' },
};

export function BuildStatusPill({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status.replace(/_/g, ' '), tone: 'draft' };
  return <span className={`status-pill status-pill--${meta.tone}`}>{meta.label}</span>;
}

export function Field({
  id,
  label,
  hint,
  optional,
  children,
  count,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  optional?: boolean;
  children: ReactNode;
  count?: string;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {optional && <span className="optional">optional</span>}
      </label>
      {children}
      {(hint || count) && (
        <p className="field__hint field__hint--split">
          <span>{hint}</span>
          {count && <span>{count}</span>}
        </p>
      )}
    </div>
  );
}

export function ToggleRow({
  checked,
  onChange,
  label,
  description,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
  id: string;
}) {
  return (
    <label className="wtap-toggle" htmlFor={id}>
      <span className="wtap-toggle__text">
        <strong>{label}</strong>
        <span>{description}</span>
      </span>
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="wtap-toggle__track" aria-hidden="true">
        <span className="wtap-toggle__thumb" />
      </span>
    </label>
  );
}
