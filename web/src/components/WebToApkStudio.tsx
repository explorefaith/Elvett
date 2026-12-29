import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  analyzeZipFile,
  formatBytes,
  MAX_ICON_BYTES,
  MAX_PROJECT_BYTES,
  MAX_SPLASH_BYTES,
  preparePngUpload,
  studioApi,
  uploadToSignedTarget,
  validateStudioConfig,
  type PreparedPng,
  type StudioAnalysis,
  type StudioBuildDetail,
  type StudioBuildJob,
  type StudioBuildSummary,
  type StudioConfig,
  type StudioDownloadInfo,
  type StudioPrepareResponse,
} from '../lib/studio';
import { AnalysisReport } from './webtoapk/AnalysisReport';
import { BuildHistory } from './webtoapk/BuildHistory';
import { BuildProgress } from './webtoapk/BuildProgress';
import { BuildResult } from './webtoapk/BuildResult';
import { Field, Glyph, ToggleRow } from './webtoapk/ui';

type StudioDeveloper = {
  id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
  description: string;
  github_username?: string;
};

type Notice = { kind: 'success' | 'error' | 'info'; text: string };
type Phase = 'upload' | 'configure' | 'building' | 'result';

function prettyName(filename: string): string {
  const base = filename.replace(/\.zip$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!base) return 'My App';
  return base
    .split(' ')
    .map((word) => (word.length > 2 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ')
    .slice(0, 60);
}

function suggestPackage(slug: string, filename: string): string {
  const dev = (slug || 'developer').toLowerCase().replace(/[^a-z0-9]/g, '') || 'developer';
  let app = filename.replace(/\.zip$/i, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!app) app = 'app';
  if (/^[0-9]/.test(app)) app = `app${app}`;
  return `com.${dev}.${app}`.slice(0, 100);
}

function baseConfig(developer: StudioDeveloper): StudioConfig {
  return {
    name: '',
    packageName: '',
    versionName: '1.0.0',
    versionCode: 1,
    developerName: developer.name || '',
    description: '',
    themeColor: '#9A6B43',
    backgroundColor: '#FFFFFF',
    orientation: 'auto',
    fullscreen: false,
    statusBarVisible: true,
    navBarBehavior: 'visible',
    internetPermission: false,
    keepScreenAwake: false,
    showSplash: false,
    entryPath: '',
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function WebToApkStudio({
  developer,
  email,
  onSignOut,
}: {
  developer: StudioDeveloper;
  email: string;
  onSignOut: () => void;
}) {
  const [view, setView] = useState<'workspace' | 'history'>('workspace');
  const [phase, setPhase] = useState<Phase>('upload');

  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<StudioAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [icon, setIcon] = useState<PreparedPng | null>(null);
  const [splash, setSplash] = useState<PreparedPng | null>(null);
  const [imageBusy, setImageBusy] = useState<'icon' | 'splash' | null>(null);
  const [config, setConfig] = useState<StudioConfig>(() => baseConfig(developer));

  const [submitting, setSubmitting] = useState(false);
  const [uploadLabel, setUploadLabel] = useState('');
  const [job, setJob] = useState<StudioBuildJob | null>(null);
  const [iconPreviewUrl, setIconPreviewUrl] = useState<string | null>(null);
  const [localIconPreview, setLocalIconPreview] = useState<string | null>(null);

  const [history, setHistory] = useState<StudioBuildSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [downloadBusy, setDownloadBusy] = useState<string | null>(null);
  const [rebuildBusy, setRebuildBusy] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [, setClockTick] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const splashInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<number | null>(null);
  const pickAfterResetRef = useRef(false);

  const busyJob = job && (job.status === 'queued' || job.status === 'running');

  function stopPolling() {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  useEffect(() => stopPolling, []);

  useEffect(() => {
    if (phase !== 'building') return undefined;
    const timer = window.setInterval(() => setClockTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  async function refreshHistory(silent = false) {
    setHistoryLoading(true);
    try {
      const result = await studioApi<{ builds: StudioBuildSummary[] }>('list-builds');
      setHistory(result.builds ?? []);
    } catch (error) {
      if (!silent) setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => {
    void refreshHistory(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pollBuild(jobId: string) {
    stopPolling();
    const tick = async () => {
      try {
        const detail = await studioApi<StudioBuildDetail>('get-build', { job_id: jobId });
        setJob(detail.job);
        setIconPreviewUrl(detail.iconPreviewUrl);
        if (detail.job.status === 'succeeded') {
          stopPolling();
          setPhase('result');
          void refreshHistory(true);
        } else if (
          detail.job.status === 'failed' ||
          detail.job.status === 'cancelled' ||
          detail.job.status === 'uploading'
        ) {
          stopPolling();
          void refreshHistory(true);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (/not found|not available|access/i.test(message)) stopPolling();
        // Other transient network errors: keep polling until the job settles.
      }
    };
    void tick();
    pollRef.current = window.setInterval(() => void tick(), 1200);
  }

  async function handleFileSelection(selected: File | null) {
    if (!selected) return;
    setAnalysisError('');
    setNotice(null);
    if (!selected.name.toLowerCase().endsWith('.zip')) {
      setAnalysisError('Upload your project as a .zip archive.');
      return;
    }
    if (!selected.size) {
      setAnalysisError('The selected ZIP file is empty.');
      return;
    }
    if (selected.size > MAX_PROJECT_BYTES) {
      setAnalysisError('Project archives are limited to 50 MB.');
      return;
    }
    setFile(selected);
    setAnalysis(null);
    setAnalyzing(true);
    try {
      const result = await analyzeZipFile(selected);
      setAnalysis(result);
      const nextName = prettyName(selected.name);
      setConfig((current) => ({
        ...current,
        name: current.name || nextName,
        packageName: current.packageName || suggestPackage(developer.slug, selected.name),
        entryPath: result.selectedEntry,
        showSplash: Boolean(splash) && current.showSplash,
      }));
      setPhase('configure');
    } catch (error) {
      setFile(null);
      setAnalysis(null);
      setAnalysisError(errorMessage(error));
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleEntryChange(entry: string) {
    if (!file) return;
    setAnalyzing(true);
    setNotice(null);
    try {
      const next = await analyzeZipFile(file, entry);
      setAnalysis(next);
      setConfig((current) => ({ ...current, entryPath: next.selectedEntry }));
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleIconFile(selected: File | null) {
    if (!selected) return;
    setImageBusy('icon');
    setNotice(null);
    try {
      const prepared = await preparePngUpload(selected, {
        maxDimension: 512,
        maxBytes: MAX_ICON_BYTES,
        label: 'Application icon',
      });
      setIcon(prepared);
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setImageBusy(null);
    }
  }

  async function handleSplashFile(selected: File | null) {
    if (!selected) return;
    setImageBusy('splash');
    setNotice(null);
    try {
      const prepared = await preparePngUpload(selected, {
        maxDimension: 1600,
        maxBytes: MAX_SPLASH_BYTES,
        label: 'Splash screen',
      });
      setSplash(prepared);
      setConfig((current) => ({ ...current, showSplash: true }));
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setImageBusy(null);
    }
  }

  function updateConfig<K extends keyof StudioConfig>(key: K, value: StudioConfig[K]) {
    setConfig((current) => ({ ...current, [key]: value }));
  }

  async function handleBuild() {
    if (!file || !analysis || submitting) return;
    const errors = validateStudioConfig(config);
    if (errors.length) {
      setNotice({ kind: 'error', text: errors[0] });
      return;
    }
    if (!analysis.ok) {
      setNotice({ kind: 'error', text: 'Fix the blocking project analysis errors before building.' });
      return;
    }
    setNotice(null);
    setSubmitting(true);
    let pendingJobId: string | null = null;
    try {
      const showSplash = Boolean(splash && config.showSplash);
      setUploadLabel('Reserving a secure upload slot…');
      const prepared = await studioApi<StudioPrepareResponse>('prepare-build', {
        project: { filename: file.name, size: file.size },
        icon: icon ? { filename: 'icon.png', size: icon.blob.size } : null,
        splash: showSplash && splash ? { filename: 'splash.png', size: splash.blob.size } : null,
      });
      pendingJobId = prepared.jobId;

      setUploadLabel('Uploading project archive…');
      await uploadToSignedTarget(prepared.uploads.project, file, 'application/zip');
      if (icon && prepared.uploads.icon) {
        setUploadLabel('Uploading application icon…');
        await uploadToSignedTarget(prepared.uploads.icon, icon.blob, 'image/png');
      }
      if (showSplash && splash && prepared.uploads.splash) {
        setUploadLabel('Uploading splash screen…');
        await uploadToSignedTarget(prepared.uploads.splash, splash.blob, 'image/png');
      }

      setUploadLabel('Queueing the Android build…');
      const started = await studioApi<{ job: StudioBuildJob }>('start-build', {
        job_id: prepared.jobId,
        entry_path: analysis.selectedEntry,
        config: {
          ...config,
          name: config.name.trim(),
          packageName: config.packageName.trim(),
          versionName: config.versionName.trim(),
          developerName: config.developerName.trim(),
          description: config.description.trim(),
          entryPath: analysis.selectedEntry,
          showSplash,
        },
      });
      pendingJobId = null;
      setJob(started.job);
      setIconPreviewUrl(null);
      setLocalIconPreview(icon?.dataUrl ?? null);
      setView('workspace');
      setPhase('building');
      void refreshHistory(true);
      pollBuild(started.job.id);
    } catch (error) {
      if (pendingJobId) {
        void studioApi('delete-build', { job_id: pendingJobId }).catch(() => undefined);
      }
      setNotice({ kind: 'error', text: errorMessage(error) });
      void refreshHistory(true);
    } finally {
      setSubmitting(false);
      setUploadLabel('');
    }
  }

  async function handleRetry(jobId: string) {
    if (rebuildBusy) return;
    setRebuildBusy(jobId);
    setNotice(null);
    try {
      const result = await studioApi<{ job: StudioBuildJob }>('retry-build', { job_id: jobId });
      setJob(result.job);
      setIconPreviewUrl(null);
      setView('workspace');
      setPhase('building');
      void refreshHistory(true);
      pollBuild(jobId);
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setRebuildBusy(null);
    }
  }

  async function handleDownload(jobId: string) {
    if (downloadBusy) return;
    setDownloadBusy(jobId);
    setNotice(null);
    try {
      const info = await studioApi<StudioDownloadInfo>('download-url', { job_id: jobId });
      const anchor = document.createElement('a');
      anchor.href = info.url;
      anchor.download = info.filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setNotice({ kind: 'info', text: `Secure download started for ${info.filename}.` });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setDownloadBusy(null);
    }
  }

  async function handleDelete(jobId: string) {
    if (deleteBusy) return;
    setDeleteBusy(jobId);
    setNotice(null);
    try {
      const result = await studioApi<{ message: string }>('delete-build', { job_id: jobId });
      setConfirmDeleteId(null);
      const wasHistory = view === 'history';
      if (job?.id === jobId) {
        resetNewBuild();
        if (wasHistory) setView('history');
      }
      await refreshHistory(true);
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setDeleteBusy(null);
    }
  }

  async function handleViewBuild(jobId: string) {
    setNotice(null);
    try {
      const detail = await studioApi<StudioBuildDetail>('get-build', { job_id: jobId });
      setJob(detail.job);
      setIconPreviewUrl(detail.iconPreviewUrl);
      setLocalIconPreview(null);
      setView('workspace');
      if (detail.job.status === 'succeeded') {
        setPhase('result');
      } else {
        setPhase('building');
        if (detail.job.status === 'queued' || detail.job.status === 'running') pollBuild(jobId);
      }
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    }
  }

  useEffect(() => {
    if (phase === 'upload' && view === 'workspace' && pickAfterResetRef.current) {
      pickAfterResetRef.current = false;
      window.setTimeout(() => fileInputRef.current?.click(), 0);
    }
  }, [phase, view]);

  function resetNewBuild(pickAfter = false) {
    stopPolling();
    setFile(null);
    setAnalysis(null);
    setAnalysisError('');
    setIcon(null);
    setSplash(null);
    setJob(null);
    setIconPreviewUrl(null);
    setLocalIconPreview(null);
    setConfig(baseConfig(developer));
    setUploadLabel('');
    setSubmitting(false);
    setPhase('upload');
    setView('workspace');
    setNotice(null);
    setConfirmDeleteId(null);
    setImageBusy(null);
    setAnalyzing(false);
    setDragActive(false);
    pickAfterResetRef.current = pickAfter;
  }

  function handlePublish() {
    if (!job) return;
    window.location.href = `/portal?build=${encodeURIComponent(job.id)}&tab=publish`;
  }

  function goUpload() {
    if (submitting) {
      setNotice({ kind: 'info', text: 'Uploading and queueing your build. Wait a moment.' });
      return;
    }
    if (busyJob) {
      setNotice({ kind: 'info', text: 'A build is in progress. Wait for it to finish before starting a new project.' });
      return;
    }
    if (phase !== 'upload' || job) {
      resetNewBuild();
    } else {
      setView('workspace');
    }
  }

  function goConfigure() {
    if (submitting) {
      setNotice({ kind: 'info', text: 'Uploading and queueing your build. Wait a moment.' });
      return;
    }
    if (!analysis) {
      setNotice({ kind: 'info', text: 'Upload a project ZIP first.' });
      return;
    }
    if (busyJob) {
      setNotice({ kind: 'info', text: 'A build is in progress. Wait for it to finish before editing the configuration.' });
      return;
    }
    setView('workspace');
    setPhase('configure');
  }

  function goBuild() {
    if (submitting) {
      setNotice({ kind: 'info', text: 'Uploading and queueing your build. Wait a moment.' });
      return;
    }
    if (!job) {
      setNotice({ kind: 'info', text: 'Configure your app and start a build first.' });
      return;
    }
    setView('workspace');
    setPhase(job.status === 'succeeded' ? 'result' : 'building');
  }

  function goResult() {
    if (submitting) {
      setNotice({ kind: 'info', text: 'Uploading and queueing your build. Wait a moment.' });
      return;
    }
    if (!job || job.status !== 'succeeded') {
      setNotice({ kind: 'info', text: 'Finish a build to see your APK.' });
      return;
    }
    setView('workspace');
    setPhase('result');
  }

  function openHistory() {
    if (submitting) {
      setNotice({ kind: 'info', text: 'Uploading and queueing your build. Wait a moment.' });
      return;
    }
    setView('history');
    setNotice(null);
    void refreshHistory(true);
  }

  const noticeBanner = notice && (
    <div className={`notice notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">
      {notice.text}
    </div>
  );

  const stepConfigureDone = Boolean(job) || phase === 'result' || phase === 'building';
  const initials = developer.name.slice(0, 1).toUpperCase();
  const showSplash = Boolean(splash && config.showSplash);
  const blockingErrors = analysis?.issues.filter((issue) => issue.severity === 'error').length ?? 0;

  return (
    <section className="studio wtap" aria-label="Web-to-APK Studio">
      <div className="shell">
        <div className="studio__layout">
          <aside className="studio-rail wtap-rail">
            <div className="studio-id">
              <div className="studio-id__avatar">
                {developer.avatar_url ? <img src={developer.avatar_url} alt="" /> : <span aria-hidden="true">{initials}</span>}
              </div>
              <div>
                <p className="studio-id__name">{developer.name}</p>
                <p className="studio-id__slug">meowpack / {developer.slug}</p>
              </div>
            </div>
            <p className="studio-id__state">
              <i className="dot dot--bronze" aria-hidden="true" /> Web-to-APK Studio
            </p>

            <nav className="studio-nav" aria-label="Web-to-APK Studio steps">
              <button type="button" className={`studio-nav__item ${view === 'workspace' && phase === 'upload' ? 'is-active' : ''}`} onClick={goUpload}>
                <Glyph name="upload" />
                <span>Upload project</span>
                {analysis && <Glyph name="check" className="wtap-nav-check" />}
              </button>
              <button
                type="button"
                className={`studio-nav__item ${view === 'workspace' && phase === 'configure' ? 'is-active' : ''}`}
                onClick={goConfigure}
              >
                <Glyph name="settings" />
                <span>Analyze &amp; configure</span>
                {stepConfigureDone && <Glyph name="check" className="wtap-nav-check" />}
              </button>
              <button
                type="button"
                className={`studio-nav__item ${view === 'workspace' && phase === 'building' ? 'is-active' : ''}`}
                onClick={goBuild}
              >
                <Glyph name="code" />
                <span>Build APK</span>
                {phase === 'result' && <Glyph name="check" className="wtap-nav-check" />}
              </button>
              <button
                type="button"
                className={`studio-nav__item ${view === 'workspace' && phase === 'result' ? 'is-active' : ''}`}
                onClick={goResult}
              >
                <Glyph name="shield" />
                <span>Download result</span>
              </button>
              <button type="button" className={`studio-nav__item ${view === 'history' ? 'is-active' : ''}`} onClick={openHistory}>
                <Glyph name="history" />
                <span>Build history</span>
                {history.length > 0 && <em>{history.length}</em>}
              </button>
            </nav>

            <div className="studio-rail__foot">
              <p className="studio-rail__note">
                Real Android SDK + Gradle builds in an isolated worker. Projects are never executed on the MeowPack site or
                API. Every APK is signed and validation-checked before download.
              </p>
              <a className="studio-rail__link" href="/portal">
                <Glyph name="back" /> Developer studio
              </a>
              <a className="studio-rail__link" href="/">
                <Glyph name="external" /> Back to MeowPack
              </a>
              <button type="button" className="studio-signout" onClick={onSignOut}>
                Sign out
              </button>
              <p className="studio-rail__note">Signed in as {email}</p>
            </div>
          </aside>

          <div className="studio-main">
            {noticeBanner}

            {view === 'history' && (
              <BuildHistory
                builds={history}
                loading={historyLoading}
                onRefresh={() => void refreshHistory(false)}
                onView={(id) => void handleViewBuild(id)}
                onDownload={(id) => void handleDownload(id)}
                downloadingId={downloadBusy}
                onRebuild={(id) => void handleRetry(id)}
                rebuildingId={rebuildBusy}
                onDelete={(id) => void handleDelete(id)}
                deletingId={deleteBusy}
                confirmDeleteId={confirmDeleteId}
                setConfirmDeleteId={setConfirmDeleteId}
                onNewBuild={() => {
                  resetNewBuild();
                }}
              />
            )}

            {view === 'workspace' && phase === 'upload' && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Web-to-APK Studio</p>
                    <h1 className="studio-title">Turn the web you built into a signed Android app.</h1>
                    <p className="studio-lede">
                      Upload a ZIP with index.html, CSS, JavaScript and assets. MeowPack analyses the project, wraps it in a
                      secure Android WebView shell, builds it with Gradle on an isolated worker, signs it and gives you an
                      installable APK.
                    </p>
                  </div>
                </header>

                <section className={`wtap-drop ${dragActive ? 'is-dragging' : ''} ${analyzing ? 'is-busy' : ''}`} aria-labelledby="wtap-drop-title">
                  <input
                    ref={fileInputRef}
                    id="wtap-file"
                    className="wtap-visually-hidden"
                    type="file"
                    accept=".zip,application/zip,application/x-zip-compressed"
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      const selected = event.target.files?.[0] ?? null;
                      event.target.value = '';
                      void handleFileSelection(selected);
                    }}
                  />
                  <div
                    className="wtap-drop__zone"
                    onDragOver={(event: DragEvent<HTMLDivElement>) => {
                      event.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={(event: DragEvent<HTMLDivElement>) => {
                      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                      setDragActive(false);
                    }}
                    onDrop={(event: DragEvent<HTMLDivElement>) => {
                      event.preventDefault();
                      setDragActive(false);
                      const dropped = event.dataTransfer.files?.[0] ?? null;
                      void handleFileSelection(dropped);
                    }}
                  >
                    <span className="wtap-drop__icon" aria-hidden="true">
                      {analyzing ? <span className="wtap-spinner wtap-spinner--lg" /> : <Glyph name="upload" />}
                    </span>
                    <h2 id="wtap-drop-title">{analyzing ? 'Reading your project…' : 'Drop your project ZIP here'}</h2>
                    <p>
                      {analyzing
                        ? 'Extracting the archive in your browser, detecting the entry point and checking resources.'
                        : 'Or choose a ZIP from your device. The archive is inspected locally first and never executed on the MeowPack website or API.'}
                    </p>
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={analyzing}
                    >
                      <Glyph name="upload" /> {analyzing ? 'Analyzing…' : 'Choose ZIP archive'}
                    </button>
                    <p className="wtap-drop__limits">ZIP up to 50 MB · index.html required · nested project folders supported · local assets and libraries welcome</p>
                  </div>
                  {analysisError && (
                    <div className="notice notice--error wtap-drop__error" role="alert">
                      {analysisError}
                    </div>
                  )}
                </section>

                <div className="wtap-upload-grid">
                  <section className="wtap-panel wtap-structure-card" aria-labelledby="wtap-structure-title">
                    <p className="kicker">Supported structure</p>
                    <h2 id="wtap-structure-title" className="wtap-panel__title wtap-panel__title--sm">
                      A normal web project is all it takes.
                    </h2>
                    <pre className="wtap-structure-pre">{`MyGame/
├── index.html
├── style.css
├── script.js
├── assets/
│   ├── images/
│   ├── sounds/
│   └── fonts/
└── other-files/`}</pre>
                    <p className="field__hint">
                      A wrapper folder is detected and removed automatically. Nested folders, local JavaScript libraries,
                      WebGL, Canvas, audio and fonts are preserved.
                    </p>
                  </section>

                  <div className="wtap-feature-grid">
                    <article className="wtap-panel wtap-feature">
                      <span className="wtap-feature__icon">
                        <Glyph name="layers" />
                      </span>
                      <h3>Real Android build</h3>
                      <p>Android SDK, JDK and Gradle run a genuine WebView wrapper build — never a simulated APK.</p>
                    </article>
                    <article className="wtap-panel wtap-feature">
                      <span className="wtap-feature__icon">
                        <Glyph name="shield" />
                      </span>
                      <h3>Signed and validated</h3>
                      <p>Every APK is aligned, signed, signature-verified and checked for package, version and permissions.</p>
                    </article>
                    <article className="wtap-panel wtap-feature">
                      <span className="wtap-feature__icon">
                        <Glyph name="publish" />
                      </span>
                      <h3>Publish to MeowPack</h3>
                      <p>Send the finished APK straight into the existing MeowPack publishing flow with metadata prefilled.</p>
                    </article>
                  </div>
                </div>
              </div>
            )}

            {view === 'workspace' && phase === 'configure' && analysis && file && (
              <div className="studio-view">
                <AnalysisReport
                  analysis={analysis}
                  projectName={file.name}
                  projectSize={file.size}
                  analyzing={analyzing}
                  onEntryChange={(entry) => void handleEntryChange(entry)}
                  onChooseAnother={() => {
                    setNotice(null);
                    resetNewBuild(true);
                  }}
                />

                {blockingErrors > 0 && (
                  <div className="notice notice--error wtap-config-blocker" role="alert">
                    This project has {blockingErrors} blocking error{blockingErrors === 1 ? '' : 's'}. Fix the files and
                    upload a new ZIP before building.
                  </div>
                )}

                <form
                  className="wtap-panel wtap-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleBuild();
                  }}
                  noValidate
                >
                  <header className="wtap-panel__head">
                    <div>
                      <p className="kicker">Application configuration</p>
                      <h2 className="wtap-panel__title">Shape the Android app.</h2>
                      <p className="wtap-panel__sub">
                        These values become the Android manifest, launcher label, resources and metadata used later when
                        publishing to MeowPack.
                      </p>
                    </div>
                  </header>

                  <section className="wtap-form-section" aria-labelledby="wtap-identity-title">
                    <div className="wtap-form-section__head">
                      <span className="form-step__num">01</span>
                      <div>
                        <h3 id="wtap-identity-title">Application identity</h3>
                        <p>Package name, version and developer details baked into the APK.</p>
                      </div>
                    </div>
                    <div className="field__row">
                      <Field id="wtap-name" label="Application name">
                        <input
                          id="wtap-name"
                          name="app-name"
                          type="text"
                          maxLength={80}
                          placeholder="My Game"
                          value={config.name}
                          onChange={(event) => updateConfig('name', event.target.value)}
                          required
                        />
                      </Field>
                      <Field id="wtap-package" label="Package name" hint="Unique Android ID. Letters, numbers and dots.">
                        <input
                          id="wtap-package"
                          name="package-name"
                          type="text"
                          inputMode="url"
                          autoCapitalize="none"
                          spellCheck={false}
                          maxLength={120}
                          placeholder="com.developer.mygame"
                          value={config.packageName}
                          onChange={(event) => updateConfig('packageName', event.target.value.replace(/\s+/g, ''))}
                          required
                        />
                      </Field>
                    </div>
                    <div className="field__row">
                      <Field id="wtap-version" label="Application version" hint="For example 1.0.0">
                        <input
                          id="wtap-version"
                          name="version-name"
                          type="text"
                          autoCapitalize="none"
                          spellCheck={false}
                          maxLength={40}
                          placeholder="1.0.0"
                          value={config.versionName}
                          onChange={(event) => updateConfig('versionName', event.target.value.replace(/\s+/g, ''))}
                          required
                        />
                      </Field>
                      <Field id="wtap-version-code" label="Version code" hint="Whole number increased with every release.">
                        <input
                          id="wtap-version-code"
                          name="version-code"
                          type="number"
                          min={1}
                          max={2100000000}
                          step={1}
                          value={config.versionCode}
                          onChange={(event) => updateConfig('versionCode', Number(event.target.value) || 0)}
                          required
                        />
                      </Field>
                    </div>
                    <div className="field__row">
                      <Field id="wtap-developer" label="Developer name">
                        <input
                          id="wtap-developer"
                          name="developer-name"
                          type="text"
                          maxLength={60}
                          value={config.developerName}
                          onChange={(event) => updateConfig('developerName', event.target.value)}
                          required
                        />
                      </Field>
                      <div className="field">
                        <label>Build target</label>
                        <div className="wtap-fixed-value">
                          <Glyph name="phone" />
                          <span>Android 8.0+ (API 24) · target API 34</span>
                        </div>
                      </div>
                    </div>
                    <Field
                      id="wtap-description"
                      label="Application description"
                      hint="Used on the build result and prefilled when publishing to MeowPack."
                      count={`${config.description.length} / 4000`}
                    >
                      <textarea
                        id="wtap-description"
                        name="description"
                        rows={3}
                        maxLength={4000}
                        placeholder="What does your game or web app do?"
                        value={config.description}
                        onChange={(event) => updateConfig('description', event.target.value)}
                      />
                    </Field>
                  </section>

                  <section className="wtap-form-section" aria-labelledby="wtap-visual-title">
                    <div className="wtap-form-section__head">
                      <span className="form-step__num">02</span>
                      <div>
                        <h3 id="wtap-visual-title">Icon &amp; splash screen</h3>
                        <p>Upload PNG, JPEG or WebP images. They are converted to Android-ready PNGs automatically.</p>
                      </div>
                    </div>
                    <div className="wtap-media-grid">
                      <div className="wtap-media-card">
                        <input
                          ref={iconInputRef}
                          id="wtap-icon-file"
                          className="wtap-visually-hidden"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(event) => {
                            const selected = event.target.files?.[0] ?? null;
                            event.target.value = '';
                            void handleIconFile(selected);
                          }}
                        />
                        <div className="wtap-media-card__preview wtap-media-card__preview--icon">
                          {icon ? <img src={icon.dataUrl} alt="Application icon preview" /> : <Glyph name="image" />}
                        </div>
                        <div className="wtap-media-card__body">
                          <strong>Application icon</strong>
                          <span>
                            {icon
                              ? `${icon.width}×${icon.height} PNG · ${formatBytes(icon.blob.size)}`
                              : 'Optional · default MeowPack-style launcher icon'}
                          </span>
                          <div className="wtap-media-card__actions">
                            <button
                              type="button"
                              className="button button--outline button--small"
                              onClick={() => iconInputRef.current?.click()}
                              disabled={imageBusy !== null}
                            >
                              <Glyph name="upload" /> {imageBusy === 'icon' ? 'Processing…' : icon ? 'Replace icon' : 'Upload icon'}
                            </button>
                            {icon && (
                              <button type="button" className="button button--ghost button--small" onClick={() => setIcon(null)}>
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="wtap-media-card">
                        <input
                          ref={splashInputRef}
                          id="wtap-splash-file"
                          className="wtap-visually-hidden"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(event) => {
                            const selected = event.target.files?.[0] ?? null;
                            event.target.value = '';
                            void handleSplashFile(selected);
                          }}
                        />
                        <div className="wtap-media-card__preview wtap-media-card__preview--splash">
                          {splash ? <img src={splash.dataUrl} alt="Splash screen preview" /> : <Glyph name="image" />}
                        </div>
                        <div className="wtap-media-card__body">
                          <strong>Splash screen</strong>
                          <span>
                            {splash
                              ? `${splash.width}×${splash.height} PNG · ${formatBytes(splash.blob.size)}`
                              : 'Optional · shown briefly while the app loads'}
                          </span>
                          <div className="wtap-media-card__actions">
                            <button
                              type="button"
                              className="button button--outline button--small"
                              onClick={() => splashInputRef.current?.click()}
                              disabled={imageBusy !== null}
                            >
                              <Glyph name="upload" /> {imageBusy === 'splash' ? 'Processing…' : splash ? 'Replace splash' : 'Upload splash'}
                            </button>
                            {splash && (
                              <button
                                type="button"
                                className="button button--ghost button--small"
                                onClick={() => {
                                  setSplash(null);
                                  updateConfig('showSplash', false);
                                }}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                          {splash && (
                            <label className="check-line wtap-media-card__check">
                              <input
                                type="checkbox"
                                checked={config.showSplash}
                                onChange={(event) => updateConfig('showSplash', event.target.checked)}
                              />
                              <span>Show splash screen on launch</span>
                            </label>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="wtap-form-section" aria-labelledby="wtap-behavior-title">
                    <div className="wtap-form-section__head">
                      <span className="form-step__num">03</span>
                      <div>
                        <h3 id="wtap-behavior-title">Appearance &amp; behavior</h3>
                        <p>Colors, orientation, system bars, permissions and screen behavior.</p>
                      </div>
                    </div>

                    <div className="field__row">
                      <Field id="wtap-theme-color" label="Theme color" hint="Status bar and accent color.">
                        <div className="wtap-color-field">
                          <input
                            type="color"
                            aria-label="Pick theme color"
                            value={config.themeColor}
                            onChange={(event) => updateConfig('themeColor', event.target.value.toUpperCase())}
                          />
                          <input
                            id="wtap-theme-color"
                            name="theme-color"
                            type="text"
                            maxLength={7}
                            spellCheck={false}
                            value={config.themeColor}
                            onChange={(event) => updateConfig('themeColor', event.target.value.toUpperCase())}
                          />
                        </div>
                      </Field>
                      <Field id="wtap-background-color" label="Background color" hint="Launch background and splash backdrop.">
                        <div className="wtap-color-field">
                          <input
                            type="color"
                            aria-label="Pick background color"
                            value={config.backgroundColor}
                            onChange={(event) => updateConfig('backgroundColor', event.target.value.toUpperCase())}
                          />
                          <input
                            id="wtap-background-color"
                            name="background-color"
                            type="text"
                            maxLength={7}
                            spellCheck={false}
                            value={config.backgroundColor}
                            onChange={(event) => updateConfig('backgroundColor', event.target.value.toUpperCase())}
                          />
                        </div>
                      </Field>
                    </div>

                    <div className="field__row">
                      <div className="field">
                        <label>Screen orientation</label>
                        <div className="choice-row" role="group" aria-label="Screen orientation">
                          {(['portrait', 'landscape', 'auto'] as const).map((orientation) => (
                            <button
                              key={orientation}
                              type="button"
                              className={`choice ${config.orientation === orientation ? 'is-selected' : ''}`}
                              aria-pressed={config.orientation === orientation}
                              onClick={() => updateConfig('orientation', orientation)}
                            >
                              {orientation === 'portrait' ? 'Portrait' : orientation === 'landscape' ? 'Landscape' : 'Auto'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <Field id="wtap-nav-behavior" label="Navigation bar behavior">
                        <select
                          id="wtap-nav-behavior"
                          name="nav-bar-behavior"
                          value={config.navBarBehavior}
                          onChange={(event) => updateConfig('navBarBehavior', event.target.value as StudioConfig['navBarBehavior'])}
                        >
                          <option value="visible">Visible</option>
                          <option value="hidden">Hidden</option>
                          <option value="immersive">Immersive (swipe to reveal)</option>
                        </select>
                      </Field>
                    </div>

                    <div className="wtap-toggles">
                      <ToggleRow
                        id="wtap-fullscreen"
                        checked={config.fullscreen}
                        onChange={(next) => updateConfig('fullscreen', next)}
                        label="Fullscreen mode"
                        description="Hide system bars and use an immersive edge-to-edge canvas. Good for games."
                      />
                      <ToggleRow
                        id="wtap-status-bar"
                        checked={config.statusBarVisible}
                        onChange={(next) => updateConfig('statusBarVisible', next)}
                        label="Status bar visible"
                        description="Keep the clock and battery indicator visible unless fullscreen is enabled."
                      />
                      <ToggleRow
                        id="wtap-internet"
                        checked={config.internetPermission}
                        onChange={(next) => updateConfig('internetPermission', next)}
                        label="Internet permission"
                        description={
                          analysis.externalDomains.length > 0
                            ? 'Required by the external domains detected in your project.'
                            : 'Only needed if your app loads remote URLs or calls online APIs.'
                        }
                      />
                      <ToggleRow
                        id="wtap-awake"
                        checked={config.keepScreenAwake}
                        onChange={(next) => updateConfig('keepScreenAwake', next)}
                        label="Keep screen awake"
                        description="Prevent the display from sleeping while the app is open."
                      />
                    </div>
                  </section>

                  <div className="wtap-build-bar">
                    <div className="wtap-build-bar__text">
                      <p className="kicker kicker--light">Ready to compile</p>
                      <strong>
                        {config.packageName || 'com.developer.app'} · v{config.versionName || '1.0.0'} (code{' '}
                        {config.versionCode || 1})
                      </strong>
                      <span>
                        Real Android SDK + Gradle build on the worker. Usually 30–90 seconds. Nothing runs on this page
                        while the worker builds.
                      </span>
                    </div>
                    <div className="wtap-build-bar__actions">
                      {submitting && (
                        <span className="wtap-inline-status wtap-inline-status--light" aria-live="polite">
                          <span className="wtap-spinner" aria-hidden="true" /> {uploadLabel || 'Starting build…'}
                        </span>
                      )}
                      <button
                        type="submit"
                        className="button button--primary wtap-build-submit"
                        disabled={submitting || imageBusy !== null || blockingErrors > 0}
                      >
                        <Glyph name="code" /> {submitting ? 'Starting build…' : 'Build signed APK'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {view === 'workspace' && phase === 'building' && job && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Android build</p>
                    <h1 className="studio-title">Real Gradle build, live.</h1>
                    <p className="studio-lede">
                      Every stage, progress value and log line below comes directly from the build worker and the job
                      record — nothing here is simulated.
                    </p>
                  </div>
                </header>
                <BuildProgress
                  job={job}
                  onRetry={() => void handleRetry(job.id)}
                  onNewBuild={() => resetNewBuild()}
                  retrying={rebuildBusy === job.id}
                />
              </div>
            )}

            {view === 'workspace' && phase === 'result' && job && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Build result</p>
                    <h1 className="studio-title">Ready to install.</h1>
                    <p className="studio-lede">
                      Download the signed release APK, rebuild it with the same project, or send it straight into MeowPack's
                      publishing workflow.
                    </p>
                  </div>
                </header>
                <BuildResult
                  job={job}
                  iconPreviewUrl={iconPreviewUrl}
                  localIconPreview={localIconPreview}
                  downloading={downloadBusy === job.id}
                  rebuilding={rebuildBusy === job.id}
                  onDownload={() => void handleDownload(job.id)}
                  onRebuild={() => void handleRetry(job.id)}
                  onPublish={handlePublish}
                  onNewBuild={() => resetNewBuild()}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
