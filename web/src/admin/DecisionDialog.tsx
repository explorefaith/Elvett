import { useState } from 'react';
import { verificationApi } from './api';
import { Dialog } from './ui';
import { useAdmin } from './AdminPage';
import type { Submission } from './types';

export function DecisionDialog({
  submission,
  kind,
  onClose,
  onDone,
}: {
  submission: Submission;
  kind: 'approved' | 'rejected';
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useAdmin();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!reason.trim()) {
      setError('Write a short reason. It is emailed to the developer.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await verificationApi('admin-decision', {
        submissionId: submission.id,
        decision: kind,
        reason: reason.trim(),
      });
      toast(
        kind === 'approved'
          ? `${submission.package_name || 'The release'} was approved and published.`
          : `${submission.package_name || 'The release'} was rejected. The developer has the report.`,
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The decision could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={kind === 'approved' ? 'Approve this release?' : 'Reject this release?'}
      description={
        <>
          <b>{submission.package_name || submission.submission_ref}</b>
          {submission.version_name ? ` v${submission.version_name}` : ''} · scanner risk {submission.risk_score ?? 'not scored'}. The
          reason below is emailed to the developer and kept on the decision.
        </>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="adm-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={kind === 'approved' ? 'adm-btn adm-btn--primary' : 'adm-btn adm-btn--danger-solid'}
            onClick={() => void submit()}
            disabled={busy}
          >
            {busy ? 'Saving…' : kind === 'approved' ? 'Approve and publish' : 'Reject release'}
          </button>
        </>
      }
    >
      <label className="adm-field">
        <span className="adm-field__label">Reason for the developer</span>
        <textarea
          className="adm-textarea"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={
            kind === 'approved'
              ? 'e.g. The flagged permission is explained and the library is expected.'
              : 'e.g. The app requests an unnecessary SMS permission. Please remove it and resubmit.'
          }
          rows={4}
          autoFocus
        />
      </label>
      {error && <p className="adm-form-error">{error}</p>}
    </Dialog>
  );
}
