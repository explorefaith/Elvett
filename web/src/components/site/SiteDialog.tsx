import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { reportApp, submitFeedback } from '../../lib/catalog';
import { supabase } from '../../lib/supabase';

export type SiteDialogMode = 'report' | 'feedback';

const REPORT_REASONS = [
  { value: 'malware', label: 'Malware or a virus' },
  { value: 'broken', label: 'Crashes or does not work' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'policy', label: 'Breaks the rules' },
  { value: 'other', label: 'Something else' },
];

const FEEDBACK_KINDS = [
  { value: 'bug', label: 'Something is broken' },
  { value: 'idea', label: 'I have an idea' },
  { value: 'question', label: 'I have a question' },
  { value: 'other', label: 'Something else' },
];

function CheckBadge() {
  return (
    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#eaf2ff" />
      <path d="m7.4 12.4 3 3 6.2-6.6" stroke="#2875f5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Small storefront dialog used for "Report app" on a listing page and
 * "Send feedback" in the footer. Posts to /api/public; visitors may be
 * anonymous or signed in (the session token is attached when present).
 */
export function SiteDialog({
  mode,
  app,
  onClose,
}: {
  mode: SiteDialogMode;
  app?: { id: string; name: string };
  onClose: () => void;
}) {
  const [reason, setReason] = useState(mode === 'report' ? 'broken' : 'bug');
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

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

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setSignedInEmail(data.session?.user.email ?? null))
      .catch(() => setSignedInEmail(null));
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (mode === 'report') {
      if (!app) return;
      setBusy(true);
      try {
        const result = await reportApp({ applicationId: app.id, reason, details: details.trim() || undefined });
        setDone(result.message);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That did not go through. Try again.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (details.trim().length < 3) {
      setError('Tell us a little more — at least a few words.');
      return;
    }
    setBusy(true);
    try {
      const result = await submitFeedback({
        category: reason,
        body: details.trim(),
        email: email.trim() || undefined,
        page: window.location.pathname,
      });
      setDone(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not go through. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'report' ? `Report ${app?.name || 'this app'}` : 'Send feedback';
  const lead =
    mode === 'report'
      ? 'Tell us what looks wrong. A moderator reads every report, and the developer never sees who sent it.'
      : 'Found a bug, have an idea, or just want to say hello? This goes straight to the MeowPack team.';

  return createPortal(
    <div className="as-dialog" role="presentation">
      <button type="button" className="as-dialog__scrim" aria-label="Close" onClick={onClose} />
      <div className="as-dialog__panel" role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" className="as-dialog__close" aria-label="Close" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
        {done ? (
          <div className="as-dialog__done">
            <CheckBadge />
            <h2>Thank you</h2>
            <p>{done}</p>
            <button type="button" className="as-btn as-btn--primary" onClick={onClose}>
              Close
            </button>
          </div>
        ) : (
          <form className="as-dialog__form" onSubmit={submit}>
            <h2>{title}</h2>
            <p className="as-dialog__lead">{lead}</p>
            <label className="as-field">
              <span className="as-field__label">{mode === 'report' ? 'What is wrong?' : 'What is this about?'}</span>
              <select className="as-input as-select" value={reason} onChange={(event) => setReason(event.target.value)} autoFocus>
                {(mode === 'report' ? REPORT_REASONS : FEEDBACK_KINDS).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="as-field">
              <span className="as-field__label">{mode === 'report' ? 'Anything else we should know?' : 'Your message'}</span>
              <textarea
                className="as-input as-textarea"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                rows={4}
                maxLength={mode === 'report' ? 2000 : 4000}
                required={mode === 'feedback'}
                placeholder={
                  mode === 'report'
                    ? 'Optional: what happened, and when?'
                    : 'Tell us what you ran into, or what would make MeowPack better.'
                }
              />
            </label>
            {mode === 'feedback' && !signedInEmail && (
              <label className="as-field">
                <span className="as-field__label">Email (optional)</span>
                <input
                  className="as-input"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Leave blank to stay anonymous"
                  autoComplete="email"
                />
              </label>
            )}
            {signedInEmail && (
              <p className="as-dialog__hint">
                We&apos;ll attach your account ({signedInEmail}) so we can follow up.
              </p>
            )}
            {error && (
              <p className="as-dialog__error" role="alert">
                {error}
              </p>
            )}
            <div className="as-dialog__actions">
              <button type="button" className="as-btn" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="as-btn as-btn--primary" disabled={busy}>
                {busy ? 'Sending…' : mode === 'report' ? 'Send report' : 'Send message'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
