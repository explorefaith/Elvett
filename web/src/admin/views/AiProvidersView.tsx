import { useState } from 'react';
import { verificationApi } from '../api';
import { fmtDateTime, fmtRelative } from '../format';
import {
  Dialog,
  EmptyState,
  ErrorNote,
  Field,
  PageHead,
  Panel,
  SkeletonRows,
  StatusPill,
  Toggle,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';

type Provider = {
  id: string;
  name: string;
  base_url: string;
  model_id: string;
  api_key_hint: string | null;
  priority: number;
  enabled: boolean;
  extra_headers: Record<string, string>;
  timeout_seconds: number;
  last_tested_at: string | null;
  last_test_status: string | null;
  last_test_error: string | null;
};

type FormState = {
  id: string | null;
  name: string;
  base_url: string;
  model_id: string;
  api_key: string;
  priority: string;
  timeout_seconds: string;
  extra_headers: string;
  enabled: boolean;
};

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  base_url: 'https://',
  model_id: '',
  api_key: '',
  priority: '10',
  timeout_seconds: '45',
  extra_headers: '',
  enabled: true,
};

export function AiProvidersView() {
  const { toast } = useAdmin();
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Provider | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const list = useLoad(() => verificationApi<{ providers: Provider[] }>('ai-providers-list'), [tick]);
  const providers = list.data?.providers ?? [];

  const openEdit = (provider: Provider) => {
    setFormError(null);
    setForm({
      id: provider.id,
      name: provider.name,
      base_url: provider.base_url,
      model_id: provider.model_id,
      api_key: '',
      priority: String(provider.priority),
      timeout_seconds: String(provider.timeout_seconds),
      extra_headers: Object.keys(provider.extra_headers ?? {}).length ? JSON.stringify(provider.extra_headers, null, 2) : '',
      enabled: provider.enabled,
    });
  };

  const save = async () => {
    if (!form) return;
    if (!form.name.trim()) return setFormError('Give the provider a name.');
    if (!form.model_id.trim()) return setFormError('Enter the model id.');
    if (!form.id && form.api_key.trim().length < 8) return setFormError('An API key is required for a new provider.');
    let extraHeaders: Record<string, string> = {};
    if (form.extra_headers.trim()) {
      try {
        const parsed = JSON.parse(form.extra_headers) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        extraHeaders = Object.fromEntries(Object.entries(parsed as Record<string, unknown>).map(([key, value]) => [key, String(value)]));
      } catch {
        return setFormError('Extra headers must be a JSON object, e.g. {"X-Title": "MeowPack"}.');
      }
    }
    setSaving(true);
    setFormError(null);
    try {
      await verificationApi('ai-provider-save', {
        id: form.id ?? undefined,
        name: form.name.trim(),
        base_url: form.base_url.trim(),
        model_id: form.model_id.trim(),
        api_key: form.api_key.trim() || undefined,
        priority: Number(form.priority) || 10,
        timeout_seconds: Number(form.timeout_seconds) || 45,
        extra_headers: extraHeaders,
        enabled: form.enabled,
      });
      toast(form.id ? `${form.name.trim()} was updated.` : `${form.name.trim()} was added. Use Test to check the connection.`);
      setForm(null);
      setTick((value) => value + 1);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save the provider.');
    } finally {
      setSaving(false);
    }
  };

  const test = async (provider: Provider) => {
    setTestingId(provider.id);
    try {
      const result = await verificationApi<{ ok: boolean; latency_ms: number; reply_preview?: string; error?: string | null }>('ai-provider-test', { id: provider.id });
      if (result.ok) toast(`${provider.name} answered in ${result.latency_ms} ms${result.reply_preview ? ` (${result.reply_preview})` : ''}.`);
      else toast(`${provider.name} failed the test: ${result.error || 'no reply'}`, 'bad');
      setTick((value) => value + 1);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'The test could not be run.', 'bad');
    } finally {
      setTestingId(null);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await verificationApi('ai-provider-delete', { id: deleting.id });
      toast(`${deleting.name} was removed.`);
      setDeleting(null);
      setTick((value) => value + 1);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not remove the provider.', 'bad');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="AI providers"
        description="OpenAI-compatible platforms the scanner can ask for a second opinion on suspicious code. The AI only advises: it never publishes an app and never overrides a rejection."
      >
        <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" onClick={() => { setFormError(null); setForm({ ...EMPTY_FORM }); }}>
          Add provider
        </button>
      </PageHead>

      <p className="adm-footnote">
        Keys are encrypted before they are stored; only the last four characters are ever shown again. Providers are tried by priority, lowest first. If none is enabled, the worker falls back to the OPENROUTER_* environment settings.
      </p>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={4} />}
        {list.data && providers.length === 0 && (
          <EmptyState
            title="No AI providers yet."
            hint="The scanner still runs deterministic checks without one. Add a provider if you want the AI suspicious-code review on top."
          >
            <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" onClick={() => { setFormError(null); setForm({ ...EMPTY_FORM }); }}>
              Add provider
            </button>
          </EmptyState>
        )}
        {providers.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th className="adm-num">Priority</th>
                  <th>Provider</th>
                  <th>Model</th>
                  <th>Key</th>
                  <th>Enabled</th>
                  <th>Last test</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {providers.map((provider) => (
                  <tr key={provider.id}>
                    <td className="adm-num">{provider.priority}</td>
                    <td>
                      <div className="adm-cellstack">
                        <strong>{provider.name}</strong>
                        <span className="adm-identity__sub">{provider.base_url}</span>
                      </div>
                    </td>
                    <td>
                      <code className="adm-code adm-code--plain">{provider.model_id}</code>
                    </td>
                    <td className="adm-muted">{provider.api_key_hint ? `…${provider.api_key_hint}` : '—'}</td>
                    <td>{provider.enabled ? <StatusPill tone="ok">On</StatusPill> : <StatusPill tone="idle">Off</StatusPill>}</td>
                    <td>
                      {provider.last_tested_at ? (
                        <span className="adm-inline adm-gap" title={provider.last_test_error || undefined}>
                          <StatusPill tone={provider.last_test_status === 'success' ? 'ok' : 'bad'}>
                            {provider.last_test_status === 'success' ? 'Passed' : 'Failed'}
                          </StatusPill>
                          <span className="adm-muted">{fmtRelative(provider.last_tested_at)}</span>
                        </span>
                      ) : (
                        <span className="adm-muted">Not tested yet</span>
                      )}
                    </td>
                    <td>
                      <div className="adm-inline adm-gap">
                        <button type="button" className="adm-btn adm-btn--sm" disabled={testingId !== null} onClick={() => void test(provider)}>
                          {testingId === provider.id ? 'Testing…' : 'Test'}
                        </button>
                        <button type="button" className="adm-btn adm-btn--quiet adm-btn--sm" onClick={() => openEdit(provider)}>
                          Edit
                        </button>
                        <button type="button" className="adm-btn adm-btn--quiet adm-btn--sm adm-btn--danger-text" onClick={() => setDeleting(provider)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {form && (
        <Dialog
          title={form.id ? `Edit ${form.name || 'provider'}` : 'Add an AI provider'}
          description="Any OpenAI-compatible endpoint works: OpenRouter, Groq, Together, OpenAI or your own gateway. Use a public https address."
          onClose={() => setForm(null)}
          footer={
            <>
              <button type="button" className="adm-btn" onClick={() => setForm(null)} disabled={saving}>
                Cancel
              </button>
              <button type="button" className="adm-btn adm-btn--primary" onClick={() => void save()} disabled={saving}>
                {saving ? 'Saving…' : form.id ? 'Save changes' : 'Add provider'}
              </button>
            </>
          }
        >
          <div className="adm-formgrid">
            <Field label="Name">
              <input className="adm-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Groq" autoFocus />
            </Field>
            <Field label="Model id">
              <input className="adm-input" value={form.model_id} onChange={(e) => setForm({ ...form, model_id: e.target.value })} placeholder="llama-3.3-70b-versatile" />
            </Field>
          </div>
          <Field label="Base URL">
            <input className="adm-input" value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder="https://api.groq.com/openai/v1" />
          </Field>
          <Field label="API key" hint={form.id ? 'Leave blank to keep the current key.' : 'Stored encrypted; shown only as the last four characters.'}>
            <input className="adm-input" type="password" value={form.api_key} onChange={(e) => setForm({ ...form, api_key: e.target.value })} placeholder={form.id ? '•••••••• (unchanged)' : 'gsk_…'} autoComplete="off" />
          </Field>
          <div className="adm-formgrid adm-formgrid--3">
            <Field label="Priority" hint="Lower runs first.">
              <input className="adm-input" type="number" min={0} max={9999} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
            </Field>
            <Field label="Timeout (s)">
              <input className="adm-input" type="number" min={5} max={180} value={form.timeout_seconds} onChange={(e) => setForm({ ...form, timeout_seconds: e.target.value })} />
            </Field>
            <Field label="Enabled">
              <div className="adm-toggle-field">
                <Toggle label="Enabled" checked={form.enabled} onChange={(checked) => setForm({ ...form, enabled: checked })} />
              </div>
            </Field>
          </div>
          <Field label="Extra headers" hint='Optional JSON object, e.g. {"X-Title": "MeowPack"}. Authorization is not allowed here.'>
            <textarea className="adm-textarea adm-textarea--mono" value={form.extra_headers} onChange={(e) => setForm({ ...form, extra_headers: e.target.value })} rows={2} placeholder="{}" />
          </Field>
          {formError && <p className="adm-form-error">{formError}</p>}
        </Dialog>
      )}

      {deleting && (
        <Dialog
          title={`Remove ${deleting.name}?`}
          description={`The scanner stops using it immediately.${deleting.last_tested_at ? ` Last tested ${fmtDateTime(deleting.last_tested_at)}.` : ''}`}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button type="button" className="adm-btn" onClick={() => setDeleting(null)} disabled={deleteBusy}>
                Keep provider
              </button>
              <button type="button" className="adm-btn adm-btn--danger-solid" onClick={() => void remove()} disabled={deleteBusy}>
                {deleteBusy ? 'Removing…' : 'Remove provider'}
              </button>
            </>
          }
        />
      )}
    </>
  );
}
