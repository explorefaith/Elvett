import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconClose, IconSearch } from './icons';
import { initialsOf } from './format';

/* Data loading ---------------------------------------------------------------- */

export type LoadState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (updater: T | ((current: T | null) => T | null)) => void;
};

export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]): LoadState<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loaderRef.current()
      .then((result) => {
        if (!active) return;
        setDataState(result);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Something went wrong.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  const setData = useCallback((updater: T | ((current: T | null) => T | null)) => {
    setDataState((current) => (typeof updater === 'function' ? (updater as (c: T | null) => T | null)(current) : updater));
  }, []);
  return { data, loading, error, reload, setData };
}

export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/* Page furniture --------------------------------------------------------------- */

export function PageHead({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <header className="adm-pagehead">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="adm-pagehead__actions">{children}</div>}
    </header>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
  flush = false,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`adm-panel ${className}`.trim()}>
      {(title || action) && (
        <div className="adm-panel__head">
          <div>
            {title && <h2 className="adm-panel__title">{title}</h2>}
            {subtitle && <p className="adm-panel__sub">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? 'adm-panel__flush' : 'adm-panel__body'}>{children}</div>
    </section>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="adm-toolbar">{children}</div>;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search',
  width,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  width?: number;
}) {
  return (
    <label className="adm-search" style={width ? { width } : undefined}>
      <IconSearch size={15} />
      <input
        className="adm-input"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
      />
    </label>
  );
}

export function Select({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  ariaLabel: string;
}) {
  return (
    <select className="adm-select" value={value} onChange={(event) => onChange(event.target.value)} aria-label={ariaLabel}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="adm-segmented" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={option.value === value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs({
  value,
  onChange,
  tabs,
}: {
  value: string;
  onChange: (value: string) => void;
  tabs: { value: string; label: string; count?: number }[];
}) {
  return (
    <div className="adm-tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={tab.value === value}
          className={tab.value === value ? 'is-active' : ''}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
          {typeof tab.count === 'number' && <span className="adm-tabs__count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'idle' | 'critical';

export function StatusPill({ tone = 'idle', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`adm-pill adm-pill--${tone}`}>{children}</span>;
}

export function appStatusTone(status?: string | null): Tone {
  switch (status) {
    case 'published':
      return 'ok';
    case 'pending_review':
      return 'info';
    case 'suspended':
    case 'rejected':
      return 'bad';
    default:
      return 'idle';
  }
}

export function decisionTone(decision?: string | null): Tone {
  switch (decision) {
    case 'approved':
      return 'ok';
    case 'rejected':
      return 'bad';
    case 'manual_review':
      return 'warn';
    default:
      return 'idle';
  }
}

export function severityTone(severity?: string | null): Tone {
  switch (severity) {
    case 'critical':
      return 'critical';
    case 'high':
      return 'bad';
    case 'medium':
      return 'warn';
    case 'low':
      return 'info';
    default:
      return 'idle';
  }
}

export function riskTone(score?: number | null): Tone {
  if (score === null || score === undefined) return 'idle';
  if (score >= 60) return 'bad';
  if (score >= 25) return 'warn';
  if (score > 0) return 'info';
  return 'ok';
}

export function ticketStatusTone(status?: string | null): Tone {
  switch (status) {
    case 'open':
      return 'info';
    case 'in_progress':
    case 'reviewing':
      return 'warn';
    case 'resolved':
      return 'ok';
    case 'dismissed':
      return 'idle';
    default:
      return 'idle';
  }
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  return (
    <div className="adm-pagination">
      <span>
        {start}–{end} of {total}
      </span>
      <div className="adm-pagination__buttons">
        <button type="button" className="adm-btn adm-btn--sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span className="adm-pagination__page">
          {page} / {pages}
        </span>
        <button type="button" className="adm-btn adm-btn--sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

export function EmptyState({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="adm-empty">
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
      {children}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="adm-skeleton-list" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="adm-skeleton" style={{ width: `${88 - (index % 3) * 9}%` }} />
      ))}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="adm-error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="adm-btn adm-btn--sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Avatar({
  src,
  name,
  size = 30,
  square = false,
}: {
  src?: string | null;
  name?: string | null;
  size?: number;
  square?: boolean;
}) {
  const style = { width: size, height: size, borderRadius: square ? Math.round(size * 0.28) : '50%', fontSize: Math.round(size * 0.38) };
  if (src) {
    return <img className="adm-avatar" src={src} alt="" style={style} loading="lazy" decoding="async" />;
  }
  return (
    <span className="adm-avatar adm-avatar--fallback" style={style} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}

export function VerifiedSeal({ size = 15 }: { size?: number }) {
  return (
    <svg className="adm-seal" width={size} height={size} viewBox="0 0 24 24" aria-label="Verified developer" role="img">
      <path
        d="M12 1.8 14.5 3.9l3.2-.2 1.1 3 2.8 1.7-.6 3.1.6 3.1-2.8 1.7-1.1 3-3.2-.2L12 22.2l-2.5-2.1-3.2.2-1.1-3-2.8-1.7.6-3.1-.6-3.1 2.8-1.7 1.1-3 3.2.2L12 1.8Z"
        fill="#2875f5"
      />
      <path d="m8.2 11.6 2.6 2.6 5-5.1" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="adm-field">
      <span className="adm-field__label">{label}</span>
      {children}
      {hint && <span className="adm-field__hint">{hint}</span>}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`adm-toggle ${checked ? 'is-on' : ''}`.trim()}
      onClick={() => onChange(!checked)}
    >
      <span className="adm-toggle__dot" />
    </button>
  );
}

/* Overlays --------------------------------------------------------------------- */

function useOverlay(onClose: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);
}

export function Drawer({ onClose, children, footer }: { onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useOverlay(onClose);
  return createPortal(
    <>
      <div className="adm-scrim" onClick={onClose} />
      <aside className="adm-drawer" role="dialog" aria-modal="true">
        {children}
        {footer && <div className="adm-drawer__foot">{footer}</div>}
      </aside>
    </>,
    document.body,
  );
}

export function DrawerHead({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="adm-drawer__head">
      <div className="adm-drawer__heading">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
        {children}
      </div>
      <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={onClose} aria-label="Close">
        <IconClose size={17} />
      </button>
    </div>
  );
}

export function Dialog({
  title,
  description,
  onClose,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  useOverlay(onClose);
  return createPortal(
    <>
      <div className="adm-scrim adm-scrim--dialog" onClick={onClose} />
      <div className="adm-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="adm-dialog__title">{title}</h2>
        {description && <p className="adm-dialog__desc">{description}</p>}
        {children && <div className="adm-dialog__body">{children}</div>}
        {footer && <div className="adm-dialog__foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

/** Props for a two-column detail list inside drawers. */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="adm-details">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
