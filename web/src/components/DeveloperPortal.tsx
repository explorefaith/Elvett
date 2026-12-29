import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { prepareImageDataUrl, studioApi, type StudioBuildDetail, type StudioBuildJob } from '../lib/studio';
import {
  developerApi,
  type PortalApplication,
  type PortalDashboard,
  type PortalDeveloper,
  type PortalJob,
  type PortalReview,
  type PublishResult,
} from '../lib/portal';

type PortalTab = 'overview' | 'apps' | 'publish' | 'reviews' | 'profile';
type Notice = { kind: 'success' | 'error' | 'info'; text: string };
type PublishSuccess = { applicationId: string; message: string };

type DeveloperPortalProps = {
  developer: PortalDeveloper;
  email: string;
  onDeveloperUpdate: (developer: PortalDeveloper) => void;
  onSignOut: () => void;
};

const TABS: Array<{ id: PortalTab; label: string; glyph: string }> = [
  { id: 'overview', label: 'Overview', glyph: 'overview' },
  { id: 'apps', label: 'My apps', glyph: 'apps' },
  { id: 'publish', label: 'Publish release', glyph: 'publish' },
  { id: 'reviews', label: 'Reviews', glyph: 'reviews' },
  { id: 'profile', label: 'Profile', glyph: 'profile' },
];

const GLYPHS: Record<string, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="5.5" height="5.5" rx="1.2" />
      <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.2" />
      <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.2" />
      <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.2" />
    </>
  ),
  apps: (
    <>
      <rect x="4" y="4" width="12" height="12" rx="3" />
      <path d="M8 8h4M8 12h4" />
    </>
  ),
  publish: (
    <>
      <path d="M10 13V4m0 0L6.5 7.5M10 4l3.5 3.5" />
      <path d="M4 13.5v1.2A1.3 1.3 0 0 0 5.3 16h9.4a1.3 1.3 0 0 0 1.3-1.3v-1.2" />
    </>
  ),
  reviews: <path d="m10 3.2 2 4.1 4.5.7-3.3 3.2.8 4.5L10 13.5l-4 2.2.8-4.5L3.5 8l4.5-.7 2-4.1Z" />,
  profile: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4.5 16.2c.8-2.6 2.8-3.9 5.5-3.9s4.7 1.3 5.5 3.9" />
    </>
  ),
  sync: (
    <>
      <path d="M16 10a6 6 0 0 1-10.4 4.1M4 10a6 6 0 0 1 10.4-4.1" />
      <path d="M14.5 3v3h-3M5.5 17v-3h3" />
    </>
  ),
  external: (
    <>
      <path d="M8 4H4.8A1.3 1.3 0 0 0 3.5 5.3v9.4a1.3 1.3 0 0 0 1.3 1.3h9.4a1.3 1.3 0 0 0 1.3-1.3V12" />
      <path d="M10.5 3.5h6v6M16.5 3.5 9 11" />
    </>
  ),
  check: <path d="m4 10.5 3.7 3.7L16 5.8" />,
  trash: (
    <>
      <path d="M4 6h12M8 6V4.2h4V6M6 6l.7 10h6.6L14 6" />
    </>
  ),
  copy: (
    <>
      <rect x="7" y="6.5" width="9" height="9" rx="1.5" />
      <path d="M13 6.5V5.3A1.3 1.3 0 0 0 11.7 4H5.3A1.3 1.3 0 0 0 4 5.3v6.4A1.3 1.3 0 0 0 5.3 13H7" />
    </>
  ),
  back: <path d="M12 4.5 6.5 10l5.5 5.5" />,
  download: (
    <>
      <path d="M10 3.5v9m0 0 3.5-3.5M10 12.5 6.5 9M4 16h12" />
    </>
  ),
  plus: <path d="M10 4v12M4 10h12" />,
  code: <path d="m7 6.5-3.4 3.5L7 13.5M13 6.5l3.4 3.5-3.4 3.5M11.4 4.6 8.6 15.4" />,
  upload: <><path d="M10 13.5V3.8m0 0L6.4 7.4M10 3.8l3.6 3.6" /><path d="M3.8 13.2v1.5a1.3 1.3 0 0 0 1.3 1.3h9.8a1.3 1.3 0 0 0 1.3-1.3v-1.5" /></>,
};

const STATUS: Record<string, { label: string; tone: string }> = {
  published: { label: 'Published', tone: 'live' },
  draft: { label: 'Draft', tone: 'draft' },
  pending_review: { label: 'In review', tone: 'wait' },
  rejected: { label: 'Rejected', tone: 'bad' },
  suspended: { label: 'Suspended', tone: 'bad' },
  queued: { label: 'Queued', tone: 'wait' },
  processing: { label: 'Processing', tone: 'wait' },
  failed: { label: 'Failed', tone: 'bad' },
};

function Glyph({ name }: { name: string }) {
  return (
    <svg className="glyph" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {GLYPHS[name]}
    </svg>
  );
}

function StatusPill({ status }: { status: string }) {
  const meta = STATUS[status] ?? { label: status.replace(/_/g, ' '), tone: 'draft' };
  return <span className={`status-pill status-pill--${meta.tone}`}>{meta.label}</span>;
}

function Stars({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="stars" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg key={star} className={star <= rounded ? 'star star--on' : 'star'} viewBox="0 0 16 16" aria-hidden="true">
          <path d="m8 2 1.8 3.7 4.1.6-3 2.9.7 4.1L8 11.4 4.4 13.3l.7-4.1-3-2.9 4.1-.6L8 2Z" />
        </svg>
      ))}
    </span>
  );
}

function AppIcon({ app, size = 'md' }: { app: PortalApplication; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`app-icon app-icon--${size}`}>
      {app.icon_url ? <img src={app.icon_url} alt="" loading="lazy" /> : <span aria-hidden="true">{app.name.slice(0, 1).toUpperCase()}</span>}
    </span>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  const mb = bytes / 1048576;
  if (mb >= 1) return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatNumber(value: number): string {
  if (value >= 1000000) return `${(value / 1000000).toFixed(value >= 10000000 ? 0 : 1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}K`;
  return value.toLocaleString('en');
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function isHttps(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

function optionalHttps(value: string, label: string): string | null {
  const clean = value.trim();
  if (!clean) return null;
  if (!isHttps(clean)) throw new Error(`${label} must be a full https:// link.`);
  return clean;
}

function parseScreenshotLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function jobTag(job: PortalJob): string {
  if (job.release_url.startsWith('web-to-apk:')) return 'Generated APK';
  const detailTag = job.validation_details?.tag;
  if (typeof detailTag === 'string' && detailTag) return detailTag;
  const last = job.release_url.split('/').filter(Boolean).pop();
  return last || 'Release';
}

export function DeveloperPortal({ developer, email, onDeveloperUpdate, onSignOut }: DeveloperPortalProps) {
  const [dashboard, setDashboard] = useState<PortalDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<PortalTab>('overview');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const [publishSuccess, setPublishSuccess] = useState<PublishSuccess | null>(null);
  const [releaseUrl, setReleaseUrl] = useState('');
  const [appName, setAppName] = useState('');
  const [appType, setAppType] = useState<'app' | 'game'>('app');
  const [categorySlug, setCategorySlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [privacyUrl, setPrivacyUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [featureGraphicUrl, setFeatureGraphicUrl] = useState('');
  const [featuredDescription, setFeaturedDescription] = useState('');
  const [screenshotText, setScreenshotText] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [buildSource, setBuildSource] = useState<{ job: StudioBuildJob; iconPreviewUrl: string | null } | null>(null);
  const [buildLoading, setBuildLoading] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const iconUploadRef = useRef<HTMLInputElement | null>(null);
  const featureUploadRef = useRef<HTMLInputElement | null>(null);
  const screenshotUploadRef = useRef<HTMLInputElement | null>(null);

  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<'app' | 'game'>('app');
  const [editCategory, setEditCategory] = useState('');
  const [editShort, setEditShort] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editFeatured, setEditFeatured] = useState('');
  const [editIcon, setEditIcon] = useState('');
  const [editGraphic, setEditGraphic] = useState('');
  const [editPrivacy, setEditPrivacy] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editScreenshots, setEditScreenshots] = useState('');
  const [editFree, setEditFree] = useState(true);

  const [profileName, setProfileName] = useState(developer.name);
  const [profileSlug, setProfileSlug] = useState(developer.slug);
  const [profileDescription, setProfileDescription] = useState(developer.description);
  const [profileGithub, setProfileGithub] = useState(developer.github_username);
  const [profileWebsite, setProfileWebsite] = useState(developer.website ?? '');
  const [profileAvatar, setProfileAvatar] = useState(developer.avatar_url ?? '');

  const activeDeveloper = dashboard?.developer ?? developer;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    developerApi<PortalDashboard>('dashboard')
      .then((data) => {
        if (!alive) return;
        setDashboard(data);
        if (data.developer) onDeveloperUpdate(data.developer);
      })
      .catch((error) => {
        if (!alive) return;
        setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // Reload only when a different developer signs in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [developer.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'publish') setTab('publish');
    const buildId = params.get('build');
    if (!buildId) return undefined;
    let alive = true;
    setBuildLoading(true);
    setTab('publish');
    studioApi<StudioBuildDetail>('get-build', { job_id: buildId })
      .then((detail) => {
        if (!alive) return;
        const job = detail.job;
        if (job.status !== 'succeeded' || !job.downloadAvailable) {
          setNotice({ kind: 'error', text: 'That build has no finished APK to publish yet.' });
          return;
        }
        setBuildSource({ job, iconPreviewUrl: detail.iconPreviewUrl });
        const cfg = job.config || ({} as StudioBuildJob['config']);
        const description = String(cfg.description || '').trim();
        setAppName(String(cfg.name || job.result?.label || job.projectName || '').slice(0, 80));
        setFullDescription(description.slice(0, 8000));
        if (description.length >= 10 && description.length <= 160) setShortDescription(description);
        setIconUrl('');
      })
      .catch((error) => {
        if (alive) setNotice({ kind: 'error', text: errorMessage(error) });
      })
      .finally(() => {
        if (alive) setBuildLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const categories = dashboard?.categories ?? [];
  const categoriesForType = categories.filter((category) => category.app_type === appType);
  const editCategoriesForType = categories.filter((category) => category.app_type === editType);
  const applications = dashboard?.applications ?? [];
  const reviews = dashboard?.reviews ?? [];
  const jobs = dashboard?.jobs ?? [];
  const stats = dashboard?.stats ?? { published: 0, drafts: 0, installs: 0, rating: 0, reviews: 0, apps: 0 };
  const selectedApp = applications.find((app) => app.id === selectedAppId) ?? null;

  useEffect(() => {
    if (categoriesForType.length && !categoriesForType.some((category) => category.slug === categorySlug)) {
      setCategorySlug(categoriesForType[0].slug);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard, appType]);

  useEffect(() => {
    if (selectedApp) {
      setEditName(selectedApp.name);
      setEditType(selectedApp.app_type);
      setEditCategory(selectedApp.category?.slug ?? '');
      setEditShort(selectedApp.short_description);
      setEditDesc(selectedApp.description);
      setEditFeatured(selectedApp.featured_description ?? '');
      setEditIcon(selectedApp.icon_url ?? '');
      setEditGraphic(selectedApp.feature_graphic_url ?? '');
      setEditPrivacy(selectedApp.privacy_policy_url ?? '');
      setEditWebsite(selectedApp.website_url ?? '');
      setEditScreenshots(selectedApp.screenshots.map((shot) => shot.url).join('\n'));
      setEditFree(selectedApp.is_free);
      setConfirmDelete(false);
    }
    // Reset the edit form when the managed app or its saved revision changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApp?.id, selectedApp?.updated_at]);

  useEffect(() => {
    const current = dashboard?.developer;
    if (!current) return;
    setProfileName(current.name);
    setProfileSlug(current.slug);
    setProfileDescription(current.description);
    setProfileGithub(current.github_username);
    setProfileWebsite(current.website ?? '');
    setProfileAvatar(current.avatar_url ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard?.developer?.updated_at, developer.id]);

  async function refreshDashboard() {
    const data = await developerApi<PortalDashboard>('dashboard');
    setDashboard(data);
    if (data.developer) onDeveloperUpdate(data.developer);
  }

  function openTab(next: PortalTab) {
    setTab(next);
    setNotice(null);
    setConfirmDelete(false);
    if (next === 'apps') setSelectedAppId(null);
    if (next === 'publish') setPublishSuccess(null);
  }

  function openManager(appId: string) {
    setSelectedAppId(appId);
    setTab('apps');
    setNotice(null);
    setConfirmDelete(false);
  }

  function resetPublishForm() {
    setBuildSource(null);
    setReleaseUrl('');
    setAppName('');
    setShortDescription('');
    setFullDescription('');
    setPrivacyUrl('');
    setWebsiteUrl('');
    setIconUrl('');
    setFeatureGraphicUrl('');
    setFeaturedDescription('');
    setScreenshotText('');
    setSelectedTags([]);
  }

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy === 'publish') return;
    setNotice(null);
    setPublishSuccess(null);

    try {
      const publishingBuild = Boolean(buildSource);
      if (!publishingBuild && (!releaseUrl.trim() || !isHttps(releaseUrl.trim()))) {
        throw new Error('Paste a public GitHub release link, like https://github.com/owner/repo/releases/tag/v1.0.0.');
      }
      if (appName.trim().length < 2 || appName.trim().length > 80) throw new Error('App name must be between 2 and 80 characters.');
      if (!categorySlug) throw new Error('Choose a category for this app.');
      if (shortDescription.trim().length < 10 || shortDescription.trim().length > 160) {
        throw new Error('Short description must be between 10 and 160 characters.');
      }
      if (fullDescription.trim().length < 20 || fullDescription.trim().length > 8000) {
        throw new Error('Full description must be between 20 and 8000 characters.');
      }
      if (!isHttps(privacyUrl.trim())) throw new Error('Add a full https:// privacy policy link.');
      const website = optionalHttps(websiteUrl, 'Website link');
      const icon = optionalHttps(iconUrl, 'Icon link');
      const graphic = optionalHttps(featureGraphicUrl, 'Feature graphic link');
      const screenshots = parseScreenshotLines(screenshotText);
      if (screenshots.length > 8) throw new Error('Add up to 8 screenshots.');
      screenshots.forEach((url, index) => {
        if (!isHttps(url)) throw new Error(`Screenshot ${index + 1} must be a full https:// link.`);
      });

      setBusy('publish');
      const metadata = {
        name: appName.trim(),
        short_description: shortDescription.trim(),
        description: fullDescription.trim(),
        category_slug: categorySlug,
        app_type: appType,
        icon_url: icon,
        feature_graphic_url: graphic,
        screenshot_urls: screenshots,
        privacy_policy_url: privacyUrl.trim(),
        website_url: website,
        tags: selectedTags,
        featured_description: featuredDescription.trim() || null,
      };
      const result = publishingBuild && buildSource
        ? await developerApi<PublishResult>('publish-build', {
            build_id: buildSource.job.id,
            ...metadata,
          })
        : await developerApi<PublishResult>('publish', {
            release_url: releaseUrl.trim(),
            ...metadata,
          });
      resetPublishForm();
      if (publishingBuild) window.history.replaceState({}, '', '/portal');
      await refreshDashboard();
      setPublishSuccess({ applicationId: result.applicationId, message: result.message });
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function handleSync(app: PortalApplication) {
    setNotice(null);
    setBusy(`sync:${app.id}`);
    try {
      const result = await developerApi<{ message: string }>('sync-release', { application_id: app.id });
      await refreshDashboard();
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveListing(event: FormEvent<HTMLFormElement>, app: PortalApplication) {
    event.preventDefault();
    if (busy === 'save-listing') return;
    setNotice(null);
    try {
      if (editName.trim().length < 2 || editName.trim().length > 80) throw new Error('App name must be between 2 and 80 characters.');
      if (!editCategory) throw new Error('Choose a category for this app.');
      if (!editShort.trim() || editShort.trim().length > 160) throw new Error('Short description must be between 1 and 160 characters.');
      if (editDesc.trim().length > 8000) throw new Error('Full description must be 8000 characters or fewer.');
      const privacy = optionalHttps(editPrivacy, 'Privacy policy link');
      const website = optionalHttps(editWebsite, 'Website link');
      const icon = optionalHttps(editIcon, 'Icon link');
      const graphic = optionalHttps(editGraphic, 'Feature graphic link');
      const screenshots = parseScreenshotLines(editScreenshots);
      if (screenshots.length > 8) throw new Error('Add up to 8 screenshots.');
      screenshots.forEach((url, index) => {
        if (!isHttps(url)) throw new Error(`Screenshot ${index + 1} must be a full https:// link.`);
      });

      setBusy('save-listing');
      const result = await developerApi<{ message: string }>('update-listing', {
        application_id: app.id,
        name: editName.trim(),
        app_type: editType,
        category_slug: editCategory,
        short_description: editShort.trim(),
        description: editDesc.trim(),
        featured_description: editFeatured.trim() || null,
        icon_url: icon,
        feature_graphic_url: graphic,
        privacy_policy_url: privacy,
        website_url: website,
        is_free: editFree,
        screenshots,
      });
      await refreshDashboard();
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function handleSetStatus(app: PortalApplication, status: 'published' | 'draft') {
    setNotice(null);
    setBusy(`status:${app.id}`);
    try {
      const result = await developerApi<{ message: string }>('set-listing-status', { application_id: app.id, status });
      await refreshDashboard();
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(app: PortalApplication) {
    setNotice(null);
    setBusy(`delete:${app.id}`);
    try {
      const result = await developerApi<{ message: string }>('delete-application', { application_id: app.id });
      setConfirmDelete(false);
      setSelectedAppId(null);
      await refreshDashboard();
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function copyChecksum(appId: string, sha256: string) {
    try {
      await navigator.clipboard.writeText(sha256);
      setCopiedSha(appId);
      window.setTimeout(() => setCopiedSha((current) => (current === appId ? null : current)), 1800);
    } catch {
      setNotice({ kind: 'info', text: 'Could not copy automatically. Select the checksum text and copy it.' });
    }
  }

  async function handleReply(review: PortalReview) {
    const reply = (replyDrafts[review.id] ?? review.developer_reply ?? '').trim();
    if (reply.length < 2 || reply.length > 1000) {
      setNotice({ kind: 'error', text: 'A reply must be between 2 and 1000 characters.' });
      return;
    }
    setNotice(null);
    setBusy(`reply:${review.id}`);
    try {
      const result = await developerApi<{ message: string }>('reply-review', { review_id: review.id, reply });
      setReplyDrafts((current) => {
        const next = { ...current };
        delete next[review.id];
        return next;
      });
      await refreshDashboard();
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy === 'profile') return;
    setNotice(null);
    try {
      if (profileName.trim().length < 2 || profileName.trim().length > 60) throw new Error('Developer name must be between 2 and 60 characters.');
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(profileSlug.trim()) || profileSlug.trim().length < 2 || profileSlug.trim().length > 48) {
        throw new Error('Storefront address must use 2–48 lowercase letters, numbers and single hyphens.');
      }
      if (profileDescription.trim().length < 20 || profileDescription.trim().length > 1200) {
        throw new Error('Describe your work in 20–1200 characters.');
      }
      if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(profileGithub.trim())) {
        throw new Error('Enter a valid GitHub username.');
      }
      const website = optionalHttps(profileWebsite, 'Website link');
      const avatar = optionalHttps(profileAvatar, 'Avatar link');

      setBusy('profile');
      const result = await developerApi<{ developer: PortalDeveloper; message: string }>('update-profile', {
        name: profileName.trim(),
        slug: profileSlug.trim(),
        description: profileDescription.trim(),
        github_username: profileGithub.trim(),
        website,
        avatar_url: avatar,
      });
      setDashboard((current) => (current ? { ...current, developer: result.developer } : current));
      onDeveloperUpdate(result.developer);
      setNotice({ kind: 'success', text: result.message });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function uploadPublishImage(
    file: File,
    kind: 'icon' | 'feature_graphic',
    maxDimension: number,
    maxBytes: number,
  ) {
    if (uploadingAsset) return;
    setNotice(null);
    setUploadingAsset(kind);
    try {
      const prepared = await prepareImageDataUrl(file, {
        maxDimension,
        maxBytes,
        format: 'png',
        label: kind === 'icon' ? 'Icon' : 'Feature graphic',
      });
      const uploaded = await studioApi<{ url: string }>('upload-asset', {
        kind,
        data_url: prepared.dataUrl,
      });
      if (kind === 'icon') setIconUrl(uploaded.url);
      else setFeatureGraphicUrl(uploaded.url);
      setNotice({ kind: 'success', text: `${kind === 'icon' ? 'Icon' : 'Feature graphic'} uploaded.` });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setUploadingAsset(null);
    }
  }

  async function uploadPublishScreenshots(fileList: FileList | null) {
    if (!fileList?.length || uploadingAsset) return;
    setNotice(null);
    setUploadingAsset('screenshot');
    try {
      const current = parseScreenshotLines(screenshotText);
      if (current.length >= 8) throw new Error('Add up to 8 screenshots.');
      const files = Array.from(fileList).slice(0, 8 - current.length);
      const added: string[] = [];
      for (const file of files) {
        const prepared = await prepareImageDataUrl(file, {
          maxDimension: 1600,
          maxBytes: 2.5 * 1024 * 1024,
          format: 'jpeg',
          label: 'Screenshot',
        });
        const uploaded = await studioApi<{ url: string }>('upload-asset', {
          kind: 'screenshot',
          data_url: prepared.dataUrl,
        });
        added.push(uploaded.url);
      }
      setScreenshotText([...current, ...added].join('\n'));
      setNotice({ kind: 'success', text: `${added.length} screenshot${added.length === 1 ? '' : 's'} uploaded.` });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setUploadingAsset(null);
    }
  }

  function handleTypeChange(nextType: 'app' | 'game') {
    setAppType(nextType);
    const nextCategory = categories.find((category) => category.app_type === nextType);
    setCategorySlug(nextCategory?.slug ?? '');
  }

  function toggleTag(slug: string) {
    setSelectedTags((current) => (current.includes(slug) ? current.filter((item) => item !== slug) : current.length >= 10 ? current : [...current, slug]));
  }

  if (loading && !dashboard) {
    return (
      <section className="studio" aria-label="Developer studio">
        <div className="shell">
          <div className="studio__layout">
            <aside className="studio-rail studio-rail--loading">
              <div className="skeleton skeleton--avatar" />
              <div className="skeleton skeleton--line" />
              <div className="skeleton skeleton--line skeleton--short" />
            </aside>
            <div className="studio-main">
              <p className="kicker">Developer studio</p>
              <h1 className="studio-title">Opening your shelf…</h1>
              <div className="studio-loading">
                <div className="skeleton skeleton--band" />
                <div className="skeleton skeleton--card" />
                <div className="skeleton skeleton--card" />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (loadError && !dashboard) {
    return (
      <section className="studio" aria-label="Developer studio">
        <div className="shell studio-error">
          <p className="kicker">Developer studio</p>
          <h1 className="studio-title">The studio did not open.</h1>
          <div className="notice notice--error" role="alert">{loadError}</div>
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              setLoading(true);
              setLoadError('');
              developerApi<PortalDashboard>('dashboard')
                .then((data) => {
                  setDashboard(data);
                  if (data.developer) onDeveloperUpdate(data.developer);
                })
                .catch((error) => setLoadError(errorMessage(error)))
                .finally(() => setLoading(false));
            }}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  const initials = activeDeveloper.name.slice(0, 1).toUpperCase();
  const navCounts: Partial<Record<PortalTab, number>> = { apps: applications.length, reviews: reviews.length };

  const noticeBanner = notice && (
    <div className={`notice notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">
      {notice.text}
    </div>
  );

  return (
    <section className="studio" aria-label="Developer studio">
      <div className="shell">
        <div className="studio__layout">
          <aside className="studio-rail">
            <div className="studio-id">
              <div className="studio-id__avatar">
                {activeDeveloper.avatar_url ? <img src={activeDeveloper.avatar_url} alt="" /> : <span aria-hidden="true">{initials}</span>}
              </div>
              <div>
                <p className="studio-id__name">{activeDeveloper.name}</p>
                <p className="studio-id__slug">meowpack / {activeDeveloper.slug}</p>
              </div>
            </div>
            <p className="studio-id__state"><i className="dot dot--bronze" aria-hidden="true" /> Developer account</p>

            <nav className="studio-nav" aria-label="Studio sections">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`studio-nav__item ${tab === item.id ? 'is-active' : ''}`}
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => openTab(item.id)}
                >
                  <Glyph name={item.glyph} />
                  <span>{item.label}</span>
                  {navCounts[item.id] !== undefined && navCounts[item.id]! > 0 && <em>{navCounts[item.id]}</em>}
                </button>
              ))}
              <a className="studio-nav__item" href="/portal/web-to-apk">
                <Glyph name="code" />
                <span>Web-to-APK Studio</span>
              </a>
            </nav>

            <div className="studio-rail__foot">
              <p className="studio-rail__note">Every listing starts from a public GitHub release owned by @{activeDeveloper.github_username}.</p>
              <a className="studio-rail__link" href="/" >
                <Glyph name="back" /> Back to MeowPack
              </a>
              <button type="button" className="studio-signout" onClick={onSignOut}>Sign out</button>
            </div>
          </aside>

          <div className="studio-main">
            {noticeBanner}

            {tab === 'overview' && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Studio overview</p>
                    <h1 className="studio-title">Your shelf, at a glance.</h1>
                    <p className="studio-lede">Publish a verified GitHub release, keep listings current, and answer the people using your apps. Signed in as {email}.</p>
                  </div>
                  <div className="studio-head__actions">
                    <a className="button button--outline studio-cta" href="/portal/web-to-apk">
                      <Glyph name="code" /> Web-to-APK Studio
                    </a>
                    <button type="button" className="button button--primary studio-cta" onClick={() => openTab('publish')}>
                      <Glyph name="plus" /> Publish a release
                    </button>
                  </div>
                </header>

                <dl className="stat-band">
                  <div>
                    <dt>Published apps</dt>
                    <dd>{stats.published}</dd>
                  </div>
                  <div>
                    <dt>Total installs</dt>
                    <dd>{formatNumber(stats.installs)}</dd>
                  </div>
                  <div>
                    <dt>Average rating</dt>
                    <dd>{stats.rating > 0 ? stats.rating.toFixed(1) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Reviews</dt>
                    <dd>{stats.reviews}</dd>
                  </div>
                </dl>

                <div className="overview-grid">
                  <section className="overview-block" aria-labelledby="overview-apps-title">
                    <div className="overview-block__head">
                      <div>
                        <h2 id="overview-apps-title">On your shelf</h2>
                        <p>{applications.length ? `${applications.length} ${applications.length === 1 ? 'listing' : 'listings'} in your studio.` : 'Your published releases will sit here.'}</p>
                      </div>
                      {applications.length > 0 && (
                        <button type="button" className="text-button" onClick={() => openTab('apps')}>See all</button>
                      )}
                    </div>
                    {applications.length === 0 ? (
                      <div className="empty-shelf">
                        <p className="empty-shelf__mark"><Glyph name="publish" /></p>
                        <h3>Nothing on the shelf yet.</h3>
                        <p>Paste a public GitHub release link. MeowPack checks the APK, reads its details, stores the checksum, and publishes the listing.</p>
                        <button type="button" className="button button--primary" onClick={() => openTab('publish')}>Publish your first app</button>
                      </div>
                    ) : (
                      <ul className="mini-shelf">
                        {applications.slice(0, 4).map((app) => (
                          <li key={app.id}>
                            <AppIcon app={app} size="sm" />
                            <div className="mini-shelf__text">
                              <button type="button" className="mini-shelf__name" onClick={() => openManager(app.id)}>{app.name}</button>
                              <span>{app.version_name || 'No release'} · {formatNumber(app.download_count)} installs</span>
                            </div>
                            <StatusPill status={app.status} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="overview-block" aria-labelledby="overview-activity-title">
                    <div className="overview-block__head">
                      <div>
                        <h2 id="overview-activity-title">Publishing activity</h2>
                        <p>The latest release checks and syncs.</p>
                      </div>
                    </div>
                    {jobs.length === 0 ? (
                      <div className="activity-empty">
                        <p>No publishing activity yet.</p>
                        <span>Each GitHub release you publish or sync is recorded here with its result.</span>
                      </div>
                    ) : (
                      <ol className="activity-list">
                        {jobs.slice(0, 7).map((job) => (
                          <li key={job.id}>
                            <div className="activity-list__top">
                              <strong>{job.application_name || jobTag(job)}</strong>
                              <StatusPill status={job.status} />
                            </div>
                            <div className="activity-list__meta">
                              <span>{job.application_name ? jobTag(job) : 'Release check'}</span>
                              <span>{formatDate(job.completed_at ?? job.created_at)}</span>
                            </div>
                            {job.status === 'failed' && job.error_message && <p className="activity-list__error">{job.error_message}</p>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </div>
              </div>
            )}

            {tab === 'apps' && !selectedApp && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Manage listings</p>
                    <h1 className="studio-title">Apps on your shelf.</h1>
                    <p className="studio-lede">Open an app to edit its listing, pull the newest GitHub release, read its release history, or take it off the shelf.</p>
                  </div>
                  <button type="button" className="button button--primary studio-cta" onClick={() => openTab('publish')}>
                    <Glyph name="plus" /> Publish a release
                  </button>
                </header>

                {applications.length === 0 ? (
                  <div className="empty-shelf empty-shelf--wide">
                    <p className="empty-shelf__mark"><Glyph name="apps" /></p>
                    <h3>Your shelf is empty.</h3>
                    <p>Your first listing starts with a published GitHub release that has one APK asset.</p>
                    <button type="button" className="button button--primary" onClick={() => openTab('publish')}>Publish an app</button>
                  </div>
                ) : (
                  <div className="shelf-table" role="list">
                    <div className="shelf-table__head" aria-hidden="true">
                      <span>App</span>
                      <span>Release</span>
                      <span>Installs</span>
                      <span>Status</span>
                      <span>Actions</span>
                    </div>
                    {applications.map((app) => (
                      <article className="shelf-row" role="listitem" key={app.id}>
                        <div className="shelf-row__app">
                          <AppIcon app={app} />
                          <div>
                            <h2>{app.name}</h2>
                            <p>{app.package_name}</p>
                            <p className="shelf-row__category">{app.category?.name ?? 'Uncategorised'} · {app.app_type === 'game' ? 'Game' : 'App'}</p>
                          </div>
                        </div>
                        <div className="shelf-row__cell">
                          <span className="shelf-row__label">Release</span>
                          <strong>{app.version_name || '—'}</strong>
                          <span>Updated {formatDate(app.last_updated_at ?? app.updated_at)}</span>
                        </div>
                        <div className="shelf-row__cell">
                          <span className="shelf-row__label">Installs</span>
                          <strong>{formatNumber(app.download_count)}</strong>
                          <span>{app.rating_count > 0 ? `${app.rating_avg.toFixed(1)} from ${app.rating_count} ratings` : 'No ratings yet'}</span>
                        </div>
                        <div className="shelf-row__cell shelf-row__cell--status">
                          <span className="shelf-row__label">Status</span>
                          <StatusPill status={app.status} />
                        </div>
                        <div className="shelf-row__actions">
                          {app.github_repo_full_name && (
                            <button
                              type="button"
                              className="button button--outline button--small"
                              onClick={() => handleSync(app)}
                              disabled={busy === `sync:${app.id}`}
                            >
                              <Glyph name="sync" /> {busy === `sync:${app.id}` ? 'Syncing…' : 'Sync release'}
                            </button>
                          )}
                          <button type="button" className="button button--primary button--small" onClick={() => openManager(app.id)}>
                            Manage
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'apps' && selectedApp && (
              <div className="studio-view">
                <button type="button" className="studio-back" onClick={() => { setSelectedAppId(null); setNotice(null); setConfirmDelete(false); }}>
                  <Glyph name="back" /> All apps
                </button>

                <header className="manager-head">
                  <div className="manager-head__main">
                    <AppIcon app={selectedApp} size="lg" />
                    <div>
                      <p className="kicker">Manage app</p>
                      <h1 className="studio-title studio-title--app">{selectedApp.name}</h1>
                      <p className="studio-lede">{selectedApp.package_name} · {selectedApp.category?.name ?? 'Uncategorised'}</p>
                    </div>
                  </div>
                  <div className="manager-head__actions">
                    {selectedApp.github_repo_full_name && (
                      <button
                        type="button"
                        className="button button--outline button--small"
                        onClick={() => handleSync(selectedApp)}
                        disabled={busy === `sync:${selectedApp.id}`}
                      >
                        <Glyph name="sync" /> {busy === `sync:${selectedApp.id}` ? 'Checking GitHub…' : 'Sync latest release'}
                      </button>
                    )}
                    {selectedApp.status === 'published' ? (
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        onClick={() => handleSetStatus(selectedApp, 'draft')}
                        disabled={busy === `status:${selectedApp.id}`}
                      >
                        {busy === `status:${selectedApp.id}` ? 'Moving…' : 'Unpublish'}
                      </button>
                    ) : selectedApp.status === 'draft' ? (
                      <button
                        type="button"
                        className="button button--primary button--small"
                        onClick={() => handleSetStatus(selectedApp, 'published')}
                        disabled={busy === `status:${selectedApp.id}`}
                      >
                        {busy === `status:${selectedApp.id}` ? 'Publishing…' : 'Publish listing'}
                      </button>
                    ) : null}
                    <button type="button" className="button button--danger-ghost button--small" onClick={() => setConfirmDelete(true)}>
                      <Glyph name="trash" /> Delete
                    </button>
                  </div>
                </header>

                {confirmDelete && (
                  <div className="danger-confirm" role="alert">
                    <div>
                      <strong>Delete {selectedApp.name}?</strong>
                      <p>Its releases, screenshots and reviews will be removed, and the package name becomes free. This cannot be undone.</p>
                    </div>
                    <div className="danger-confirm__actions">
                      <button
                        type="button"
                        className="button button--danger button--small"
                        onClick={() => handleDelete(selectedApp)}
                        disabled={busy === `delete:${selectedApp.id}`}
                      >
                        {busy === `delete:${selectedApp.id}` ? 'Deleting…' : 'Delete permanently'}
                      </button>
                      <button type="button" className="button button--ghost button--small" onClick={() => setConfirmDelete(false)}>Cancel</button>
                    </div>
                  </div>
                )}

                <div className="manager-summary">
                  <div>
                    <span>Listing status</span>
                    <StatusPill status={selectedApp.status} />
                  </div>
                  <div>
                    <span>Current release</span>
                    <strong>{selectedApp.version_name || '—'}</strong>
                  </div>
                  <div>
                    <span>Installs</span>
                    <strong>{formatNumber(selectedApp.download_count)}</strong>
                  </div>
                  <div>
                    <span>Rating</span>
                    <strong>{selectedApp.rating_count > 0 ? `${selectedApp.rating_avg.toFixed(1)} (${selectedApp.rating_count})` : 'No ratings yet'}</strong>
                  </div>
                </div>

                <section className="manager-section" aria-labelledby="release-title">
                  <div className="manager-section__head">
                    <div>
                      <h2 id="release-title">Current release</h2>
                      <p>
                        {selectedApp.github_release_url
                          ? 'Verified from GitHub. The Android app downloads the APK from this release and checks its SHA-256.'
                          : 'Built and signed by the MeowPack Web-to-APK Studio. The Android app downloads the APK from MeowPack storage and checks its SHA-256.'}
                      </p>
                    </div>
                    {selectedApp.github_release_url && (
                      <a className="text-link" href={selectedApp.github_release_url} target="_blank" rel="noreferrer">
                        View on GitHub <Glyph name="external" />
                      </a>
                    )}
                  </div>

                  <div className="release-panel">
                    <dl className="release-facts">
                      <div>
                        <dt>{selectedApp.github_repo_full_name ? 'GitHub repository' : 'Release source'}</dt>
                        <dd>{selectedApp.github_repo_full_name ?? 'MeowPack Web-to-APK Studio'}</dd>
                      </div>
                      <div>
                        <dt>Release tag</dt>
                        <dd>{selectedApp.github_tag ?? (selectedApp.github_repo_full_name ? '—' : 'Generated build')}</dd>
                      </div>
                      <div>
                        <dt>Version code</dt>
                        <dd>{selectedApp.version_code}</dd>
                      </div>
                      <div>
                        <dt>APK size</dt>
                        <dd>{formatBytes(selectedApp.download_size)}</dd>
                      </div>
                      <div>
                        <dt>Android support</dt>
                        <dd>{selectedApp.min_sdk}+{selectedApp.target_sdk ? ` (target ${selectedApp.target_sdk})` : ''}</dd>
                      </div>
                      <div>
                        <dt>Architectures</dt>
                        <dd>{selectedApp.supported_architectures.length ? selectedApp.supported_architectures.join(', ') : 'Universal'}</dd>
                      </div>
                    </dl>

                    {selectedApp.sha256 && (
                      <div className="checksum-row">
                        <div>
                          <span>SHA-256 checksum</span>
                          <code>{selectedApp.sha256}</code>
                        </div>
                        <button type="button" className="button button--outline button--small" onClick={() => copyChecksum(selectedApp.id, selectedApp.sha256)}>
                          <Glyph name="copy" /> {copiedSha === selectedApp.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}

                    {selectedApp.versions[0]?.apk_download_url && (
                      <a className="text-link release-download" href={selectedApp.versions[0].apk_download_url} target="_blank" rel="noreferrer">
                        <Glyph name="download" /> {selectedApp.versions[0].apk_asset_name ?? 'Download APK'}
                      </a>
                    )}
                  </div>

                  {selectedApp.versions.length > 0 && (
                    <div className="version-history">
                      <h3>Release history</h3>
                      <ol>
                        {selectedApp.versions.map((version) => (
                          <li key={version.id}>
                            <div className="version-history__dot" aria-hidden="true" />
                            <div className="version-history__body">
                              <div className="version-history__top">
                                <strong>{version.version_name}</strong>
                                <span>version code {version.version_code}</span>
                                {version.is_current && <em>Current</em>}
                              </div>
                              <p>{version.github_tag ?? 'Tag not recorded'} · {formatDate(version.release_date)} · {formatBytes(version.download_size)}</p>
                              {version.release_notes && <p className="version-history__notes">{version.release_notes}</p>}
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </section>

                <section className="manager-section" aria-labelledby="listing-title">
                  <div className="manager-section__head">
                    <div>
                      <h2 id="listing-title">Store listing</h2>
                      <p>These words and images are what people see on the MeowPack shelf. Release details come from GitHub and stay read-only.</p>
                    </div>
                  </div>

                  <form className="studio-form" onSubmit={(event) => handleSaveListing(event, selectedApp)} noValidate>
                    <div className="field__row">
                      <div className="field">
                        <label htmlFor="edit-name">App name</label>
                        <input id="edit-name" name="edit-name" type="text" maxLength={80} value={editName} onChange={(event) => setEditName(event.target.value)} required />
                      </div>
                      <div className="field">
                        <label htmlFor="edit-type">Type</label>
                        <div className="choice-row" role="group" aria-label="App type">
                          <button
                            type="button"
                            className={`choice ${editType === 'app' ? 'is-selected' : ''}`}
                            aria-pressed={editType === 'app'}
                            onClick={() => {
                              setEditType('app');
                              const first = categories.find((category) => category.app_type === 'app');
                              if (first && !categories.some((category) => category.slug === editCategory && category.app_type === 'app')) setEditCategory(first.slug);
                            }}
                          >
                            App
                          </button>
                          <button
                            type="button"
                            className={`choice ${editType === 'game' ? 'is-selected' : ''}`}
                            aria-pressed={editType === 'game'}
                            onClick={() => {
                              setEditType('game');
                              const first = categories.find((category) => category.app_type === 'game');
                              if (first && !categories.some((category) => category.slug === editCategory && category.app_type === 'game')) setEditCategory(first.slug);
                            }}
                          >
                            Game
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="field__row">
                      <div className="field">
                        <label htmlFor="edit-category">Category</label>
                        <select id="edit-category" name="edit-category" value={editCategory} onChange={(event) => setEditCategory(event.target.value)} required>
                          <option value="" disabled>Choose a category</option>
                          {editCategoriesForType.map((category) => (
                            <option key={category.id} value={category.slug}>{category.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="edit-featured">Featured line <span className="optional">optional</span></label>
                        <input id="edit-featured" name="edit-featured" type="text" maxLength={240} placeholder="One short line for featured placements" value={editFeatured} onChange={(event) => setEditFeatured(event.target.value)} />
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor="edit-short">Short description</label>
                      <input id="edit-short" name="edit-short" type="text" maxLength={160} value={editShort} onChange={(event) => setEditShort(event.target.value)} required />
                      <p className="field__hint field__hint--split"><span>Shown on app cards and search results.</span><span>{editShort.length} / 160</span></p>
                    </div>

                    <div className="field">
                      <label htmlFor="edit-desc">Full description</label>
                      <textarea id="edit-desc" name="edit-desc" rows={6} maxLength={8000} value={editDesc} onChange={(event) => setEditDesc(event.target.value)} required />
                      <p className="field__hint field__hint--split"><span>What the app does and who it is for.</span><span>{editDesc.length} / 8000</span></p>
                    </div>

                    <div className="field__row">
                      <div className="field">
                        <label htmlFor="edit-privacy">Privacy policy link <span className="optional">optional</span></label>
                        <input id="edit-privacy" name="edit-privacy" type="url" placeholder="https://your-site.com/privacy" value={editPrivacy} onChange={(event) => setEditPrivacy(event.target.value)} />
                      </div>
                      <div className="field">
                        <label htmlFor="edit-website">Website <span className="optional">optional</span></label>
                        <input id="edit-website" name="edit-website" type="url" placeholder="https://your-site.com" value={editWebsite} onChange={(event) => setEditWebsite(event.target.value)} />
                      </div>
                    </div>

                    <div className="field__row">
                      <div className="field">
                        <label htmlFor="edit-icon">Icon link <span className="optional">optional</span></label>
                        <input id="edit-icon" name="edit-icon" type="url" placeholder="https://…/icon.png" value={editIcon} onChange={(event) => setEditIcon(event.target.value)} />
                        <p className="field__hint">Leave empty to use the launcher icon found in the APK.</p>
                      </div>
                      <div className="field">
                        <label htmlFor="edit-graphic">Feature graphic link <span className="optional">optional</span></label>
                        <input id="edit-graphic" name="edit-graphic" type="url" placeholder="https://…/banner.png" value={editGraphic} onChange={(event) => setEditGraphic(event.target.value)} />
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor="edit-screenshots">Screenshot links <span className="optional">optional</span></label>
                      <textarea id="edit-screenshots" name="edit-screenshots" rows={3} placeholder={'https://…/screen-1.png\nhttps://…/screen-2.png'} value={editScreenshots} onChange={(event) => setEditScreenshots(event.target.value)} />
                      <p className="field__hint">One https:// image link per line, up to 8. Leave empty to remove screenshots.</p>
                    </div>

                    <label className="check-line">
                      <input type="checkbox" checked={editFree} onChange={(event) => setEditFree(event.target.checked)} />
                      <span>This app is free to download</span>
                    </label>

                    <div className="studio-form__foot">
                      <button type="submit" className="button button--primary" disabled={busy === 'save-listing'}>
                        {busy === 'save-listing' ? 'Saving…' : 'Save listing'}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            )}

            {tab === 'publish' && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">New release</p>
                    <h1 className="studio-title">{buildSource ? 'Publish your built APK.' : 'Publish from GitHub.'}</h1>
                    <p className="studio-lede">
                      {buildSource
                        ? 'Review the prefilled listing, add screenshots and a privacy policy link, then confirm publication. MeowPack re-checks the generated APK before it goes live.'
                        : 'Point MeowPack at a published release in your public repository. We read the APK, check who owns it, and put the listing on the shelf.'}
                    </p>
                  </div>
                </header>

                {publishSuccess ? (
                  <div className="publish-success">
                    <p className="publish-success__mark"><Glyph name="check" /></p>
                    <p className="kicker">Release verified</p>
                    <h2>It is on the shelf.</h2>
                    <p>{publishSuccess.message}</p>
                    <div className="publish-success__actions">
                      <button type="button" className="button button--primary" onClick={() => openManager(publishSuccess.applicationId)}>Open app manager</button>
                      <button type="button" className="button button--ghost" onClick={() => { setPublishSuccess(null); setNotice(null); }}>Publish another release</button>
                    </div>
                  </div>
                ) : (
                  <div className="publish-grid">
                    <form className="studio-form publish-form" onSubmit={handlePublish} noValidate>
                      <section className="form-step">
                        <div className="form-step__head">
                          <span className="form-step__num">01</span>
                          <div>
                            <h2>{buildSource ? 'Generated APK' : 'GitHub release link'}</h2>
                            <p>
                              {buildSource
                                ? 'This APK was built and signed by the MeowPack Web-to-APK Studio. Package, version, size and checksum come from the generated build.'
                                : `The release must be published, in a public repository owned by @${activeDeveloper.github_username}, with one .apk asset.`}
                            </p>
                          </div>
                        </div>
                        {buildLoading ? (
                          <p className="panel__loading" aria-live="polite">Loading your generated APK…</p>
                        ) : buildSource ? (
                          <div className="publish-build-card">
                            <div className="publish-build-card__icon">
                              {buildSource.iconPreviewUrl ? (
                                <img src={buildSource.iconPreviewUrl} alt="" />
                              ) : (
                                <span aria-hidden="true">{String(buildSource.job.config?.name || 'A').slice(0, 1).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="publish-build-card__text">
                              <strong>{String(buildSource.job.config?.name || buildSource.job.result?.label || buildSource.job.projectName)}</strong>
                              <span>{buildSource.job.result?.packageName || buildSource.job.apkPackage || String(buildSource.job.config?.packageName || '')}</span>
                              <span>
                                Version {buildSource.job.result?.versionName || buildSource.job.apkVersionName || String(buildSource.job.config?.versionName || '—')} (code{' '}
                                {buildSource.job.result?.versionCode ?? buildSource.job.apkVersionCode ?? 0}) ·{' '}
                                {formatBytes(buildSource.job.result?.size ?? buildSource.job.artifactSize ?? 0)}
                              </span>
                              <span className="publish-build-card__sha">
                                SHA-256 {(buildSource.job.result?.sha256 || buildSource.job.artifactSha256 || '').slice(0, 16)}…
                              </span>
                            </div>
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => {
                                setBuildSource(null);
                                resetPublishForm();
                                setNotice(null);
                              }}
                            >
                              Use a GitHub release instead
                            </button>
                          </div>
                        ) : (
                          <div className="field">
                            <label htmlFor="publish-release">Release page link</label>
                            <input
                              id="publish-release"
                              name="release-url"
                              type="url"
                              inputMode="url"
                              autoComplete="off"
                              spellCheck={false}
                              placeholder="https://github.com/your-name/your-app/releases/tag/v1.0.0"
                              value={releaseUrl}
                              onChange={(event) => setReleaseUrl(event.target.value)}
                              required
                            />
                            <p className="field__hint">Also accepts …/releases/latest. Do not paste the APK download link.</p>
                          </div>
                        )}
                      </section>

                      <section className="form-step">
                        <div className="form-step__head">
                          <span className="form-step__num">02</span>
                          <div>
                            <h2>Store listing</h2>
                            <p>Tell people what the app does. Release version, package name, size and checksum are read from the APK automatically.</p>
                          </div>
                        </div>

                        <div className="field__row">
                          <div className="field">
                            <label htmlFor="publish-name">App name</label>
                            <input id="publish-name" name="app-name" type="text" maxLength={80} placeholder="Your app name" value={appName} onChange={(event) => setAppName(event.target.value)} required />
                          </div>
                          <div className="field">
                            <label>Type</label>
                            <div className="choice-row" role="group" aria-label="App type">
                              <button type="button" className={`choice ${appType === 'app' ? 'is-selected' : ''}`} aria-pressed={appType === 'app'} onClick={() => handleTypeChange('app')}>App</button>
                              <button type="button" className={`choice ${appType === 'game' ? 'is-selected' : ''}`} aria-pressed={appType === 'game'} onClick={() => handleTypeChange('game')}>Game</button>
                            </div>
                          </div>
                        </div>

                        <div className="field">
                          <label htmlFor="publish-category">Category</label>
                          <select id="publish-category" name="category" value={categorySlug} onChange={(event) => setCategorySlug(event.target.value)} required>
                            <option value="" disabled>Choose a category</option>
                            {categoriesForType.map((category) => (
                              <option key={category.id} value={category.slug}>{category.name}</option>
                            ))}
                          </select>
                        </div>

                        <div className="field">
                          <label htmlFor="publish-short">Short description</label>
                          <input id="publish-short" name="short-description" type="text" maxLength={160} placeholder="One clear sentence about your app" value={shortDescription} onChange={(event) => setShortDescription(event.target.value)} required />
                          <p className="field__hint field__hint--split"><span>10–160 characters. Shown on app cards.</span><span>{shortDescription.length} / 160</span></p>
                        </div>

                        <div className="field">
                          <label htmlFor="publish-description">Full description</label>
                          <textarea id="publish-description" name="description" rows={6} maxLength={8000} placeholder="What does the app do? What should someone expect after installing it?" value={fullDescription} onChange={(event) => setFullDescription(event.target.value)} required />
                          <p className="field__hint field__hint--split"><span>20–8000 characters.</span><span>{fullDescription.length} / 8000</span></p>
                        </div>

                        <div className="field__row">
                          <div className="field">
                            <label htmlFor="publish-privacy">Privacy policy link</label>
                            <input id="publish-privacy" name="privacy-policy" type="url" placeholder="https://your-site.com/privacy" value={privacyUrl} onChange={(event) => setPrivacyUrl(event.target.value)} required />
                          </div>
                          <div className="field">
                            <label htmlFor="publish-website">Website <span className="optional">optional</span></label>
                            <input id="publish-website" name="website" type="url" placeholder="https://your-site.com" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} />
                          </div>
                        </div>

                        <div className="field__row">
                          <div className="field">
                            <label htmlFor="publish-icon">Icon <span className="optional">optional</span></label>
                            <div className="field__inline">
                              <input id="publish-icon" name="icon-url" type="url" placeholder="https://…/icon.png or upload" value={iconUrl} onChange={(event) => setIconUrl(event.target.value)} />
                              <input
                                ref={iconUploadRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="wtap-visually-hidden"
                                onChange={(event) => {
                                  const selected = event.target.files?.[0] ?? null;
                                  event.target.value = '';
                                  if (selected) void uploadPublishImage(selected, 'icon', 512, 2 * 1024 * 1024);
                                }}
                              />
                              <button type="button" className="button button--outline button--small" onClick={() => iconUploadRef.current?.click()} disabled={uploadingAsset !== null}>
                                <Glyph name="upload" /> {uploadingAsset === 'icon' ? 'Uploading…' : 'Upload'}
                              </button>
                            </div>
                            <p className="field__hint">Leave empty to use the launcher icon from the APK.</p>
                          </div>
                          <div className="field">
                            <label htmlFor="publish-featured">Featured line <span className="optional">optional</span></label>
                            <input id="publish-featured" name="featured-description" type="text" maxLength={240} placeholder="One short line for featured placements" value={featuredDescription} onChange={(event) => setFeaturedDescription(event.target.value)} />
                          </div>
                        </div>

                        <div className="field">
                          <label htmlFor="publish-graphic">Feature graphic <span className="optional">optional</span></label>
                          <div className="field__inline">
                            <input id="publish-graphic" name="feature-graphic" type="url" placeholder="https://…/banner.png or upload" value={featureGraphicUrl} onChange={(event) => setFeatureGraphicUrl(event.target.value)} />
                            <input
                              ref={featureUploadRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="wtap-visually-hidden"
                              onChange={(event) => {
                                const selected = event.target.files?.[0] ?? null;
                                event.target.value = '';
                                if (selected) void uploadPublishImage(selected, 'feature_graphic', 1600, 2.5 * 1024 * 1024);
                              }}
                            />
                            <button type="button" className="button button--outline button--small" onClick={() => featureUploadRef.current?.click()} disabled={uploadingAsset !== null}>
                              <Glyph name="upload" /> {uploadingAsset === 'feature_graphic' ? 'Uploading…' : 'Upload'}
                            </button>
                          </div>
                          <p className="field__hint">Promotional banner shown near the top of the listing. PNG, JPEG or WebP up to 2.5 MB.</p>
                        </div>

                        <div className="field">
                          <label htmlFor="publish-screenshots">Screenshots <span className="optional">optional</span></label>
                          <textarea id="publish-screenshots" name="screenshots" rows={3} placeholder={'https://…/screen-1.png\nhttps://…/screen-2.png'} value={screenshotText} onChange={(event) => setScreenshotText(event.target.value)} />
                          <div className="field__inline field__inline--end">
                            <input
                              ref={screenshotUploadRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              multiple
                              className="wtap-visually-hidden"
                              onChange={(event) => {
                                const files = event.target.files;
                                void uploadPublishScreenshots(files);
                                event.target.value = '';
                              }}
                            />
                            <button type="button" className="button button--outline button--small" onClick={() => screenshotUploadRef.current?.click()} disabled={uploadingAsset !== null || parseScreenshotLines(screenshotText).length >= 8}>
                              <Glyph name="upload" /> {uploadingAsset === 'screenshot' ? 'Uploading…' : 'Upload screenshots'}
                            </button>
                          </div>
                          <p className="field__hint">One https:// image link per line, up to 8. Uploaded images are stored on MeowPack and added here automatically.</p>
                        </div>

                        {(dashboard?.tags.length ?? 0) > 0 && (
                          <div className="field">
                            <label>Tags <span className="optional">optional, up to 10</span></label>
                            <div className="tag-picker">
                              {dashboard?.tags.map((tag) => (
                                <button
                                  key={tag.id}
                                  type="button"
                                  className={`tag-chip ${selectedTags.includes(tag.slug) ? 'is-selected' : ''}`}
                                  aria-pressed={selectedTags.includes(tag.slug)}
                                  onClick={() => toggleTag(tag.slug)}
                                >
                                  {tag.name}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </section>

                      <section className="form-step form-step--submit">
                        <div className="form-step__head">
                          <span className="form-step__num">03</span>
                          <div>
                            <h2>Verify and publish</h2>
                            <p>
                              {buildSource
                                ? 'MeowPack re-checks the generated APK integrity, manifest and checksum, then publishes the listing. Confirm below to put it on the shelf.'
                                : 'MeowPack downloads the APK, reads its manifest and checksum, then publishes the listing. This can take up to a minute.'}
                            </p>
                          </div>
                        </div>
                        <button type="submit" className="button button--primary publish-submit" disabled={busy === 'publish' || buildLoading}>
                          {busy === 'publish'
                            ? buildSource
                              ? 'Publishing generated APK…'
                              : 'Checking release and APK…'
                            : buildSource
                              ? 'Confirm and publish to MeowPack'
                              : 'Verify and publish'}
                        </button>
                      </section>
                    </form>

                    <aside className="publish-aside" aria-label="Publishing checklist">
                      <div className="publish-aside__card">
                        <h2>Before you publish</h2>
                        {buildSource ? (
                          <ul className="checklist">
                            <li>The APK was built, signed and validated by the Web-to-APK Studio.</li>
                            <li>MeowPack re-checks the APK checksum and manifest before publishing.</li>
                            <li>A package name that is not already on MeowPack.</li>
                            <li>A public privacy policy link.</li>
                            <li>You confirm publication explicitly with the button below.</li>
                          </ul>
                        ) : (
                          <ul className="checklist">
                            <li>Public GitHub repository owned by <strong>@{activeDeveloper.github_username}</strong>.</li>
                            <li>A published release (not a draft) with exactly one <strong>.apk</strong> file, up to 80 MB.</li>
                            <li>A package name that is not already on MeowPack.</li>
                            <li>A public privacy policy link.</li>
                            <li>Release notes are copied from the GitHub release description.</li>
                          </ul>
                        )}
                      </div>
                      <div className="publish-aside__note">
                        <p className="kicker kicker--light">What MeowPack checks</p>
                        <h2>Verified before it goes live.</h2>
                        <p>The repository owner must match your GitHub username. The APK is read for package name, version, SDK levels, permissions and architectures. Its SHA-256 is stored so the Android app can check every download.</p>
                      </div>
                    </aside>
                  </div>
                )}
              </div>
            )}

            {tab === 'reviews' && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Reviews</p>
                    <h1 className="studio-title">Reviews and replies.</h1>
                    <p className="studio-lede">Answer the people who use your apps. Replies appear under the review in the MeowPack app.</p>
                  </div>
                </header>

                {reviews.length === 0 ? (
                  <div className="empty-shelf empty-shelf--wide">
                    <p className="empty-shelf__mark"><Glyph name="reviews" /></p>
                    <h3>No reviews yet.</h3>
                    <p>{applications.length ? 'When people rate your apps, their reviews will collect here for you to answer.' : 'Publish an app first. Reviews will collect here after people install and rate it.'}</p>
                    {applications.length === 0 && (
                      <button type="button" className="button button--primary" onClick={() => openTab('publish')}>Publish an app</button>
                    )}
                  </div>
                ) : (
                  <div className="review-list">
                    {reviews.map((review) => {
                      const draft = replyDrafts[review.id] ?? review.developer_reply ?? '';
                      return (
                        <article className="review-row" key={review.id}>
                          <div className="review-row__top">
                            <div>
                              <span className="review-row__app">{review.application_name}</span>
                              <span className="review-row__author">{review.author_name} · {formatDate(review.created_at)}</span>
                            </div>
                            <Stars rating={review.rating} />
                          </div>
                          {review.title && <h2>{review.title}</h2>}
                          {review.body && <p className="review-row__body">{review.body}</p>}
                          <div className="review-row__reply">
                            {review.developer_reply && (
                              <p className="review-row__replied">
                                <strong>Your reply</strong> · {formatDate(review.developer_reply_at)}
                              </p>
                            )}
                            <label htmlFor={`reply-${review.id}`}>{review.developer_reply ? 'Update your reply' : 'Write a reply'}</label>
                            <textarea
                              id={`reply-${review.id}`}
                              name={`reply-${review.id}`}
                              rows={2}
                              maxLength={1000}
                              placeholder="Thank the reviewer or explain what changed."
                              value={draft}
                              onChange={(event) => setReplyDrafts((current) => ({ ...current, [review.id]: event.target.value }))}
                            />
                            <div className="review-row__actions">
                              <button
                                type="button"
                                className="button button--primary button--small"
                                onClick={() => handleReply(review)}
                                disabled={busy === `reply:${review.id}` || draft.trim().length < 2}
                              >
                                {busy === `reply:${review.id}` ? 'Saving…' : review.developer_reply ? 'Update reply' : 'Post reply'}
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'profile' && (
              <div className="studio-view">
                <header className="studio-head">
                  <div>
                    <p className="kicker">Developer profile</p>
                    <h1 className="studio-title">How people see you.</h1>
                    <p className="studio-lede">Your name and description appear on your listings. Your GitHub username decides which releases you can publish.</p>
                  </div>
                </header>

                <div className="profile-grid">
                  <form className="studio-form" onSubmit={handleProfileSave} noValidate>
                    <div className="field__row">
                      <div className="field">
                        <label htmlFor="profile-name">Developer or studio name</label>
                        <input id="profile-name" name="profile-name" type="text" maxLength={60} value={profileName} onChange={(event) => setProfileName(event.target.value)} required />
                      </div>
                      <div className="field">
                        <label htmlFor="profile-slug">Storefront address</label>
                        <div className="slug-input">
                          <span>meowpack /</span>
                          <input
                            id="profile-slug"
                            name="profile-slug"
                            type="text"
                            autoCapitalize="none"
                            spellCheck={false}
                            maxLength={48}
                            value={profileSlug}
                            onChange={(event) => setProfileSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                            required
                          />
                        </div>
                        <p className="field__hint">Lowercase letters, numbers and single hyphens.</p>
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor="profile-github">GitHub username</label>
                      <div className="slug-input">
                        <span>@</span>
                        <input
                          id="profile-github"
                          name="profile-github"
                          type="text"
                          autoCapitalize="none"
                          spellCheck={false}
                          maxLength={39}
                          value={profileGithub}
                          onChange={(event) => setProfileGithub(event.target.value.replace(/^@/, ''))}
                          required
                        />
                      </div>
                      <p className="field__hint">Releases can only come from repositories owned by this GitHub account.</p>
                    </div>

                    <div className="field">
                      <label htmlFor="profile-description">About your work</label>
                      <textarea id="profile-description" name="profile-description" rows={5} maxLength={1200} value={profileDescription} onChange={(event) => setProfileDescription(event.target.value)} required />
                      <p className="field__hint field__hint--split"><span>Shown on your public developer profile.</span><span>{profileDescription.length} / 1200</span></p>
                    </div>

                    <div className="field__row">
                      <div className="field">
                        <label htmlFor="profile-website">Website <span className="optional">optional</span></label>
                        <input id="profile-website" name="profile-website" type="url" placeholder="https://your-site.com" value={profileWebsite} onChange={(event) => setProfileWebsite(event.target.value)} />
                      </div>
                      <div className="field">
                        <label htmlFor="profile-avatar">Avatar link <span className="optional">optional</span></label>
                        <input id="profile-avatar" name="profile-avatar" type="url" placeholder="https://…/avatar.png" value={profileAvatar} onChange={(event) => setProfileAvatar(event.target.value)} />
                      </div>
                    </div>

                    <div className="studio-form__foot">
                      <button type="submit" className="button button--primary" disabled={busy === 'profile'}>
                        {busy === 'profile' ? 'Saving…' : 'Save profile'}
                      </button>
                    </div>
                  </form>

                  <aside className="profile-card" aria-label="Profile preview">
                    <div className="profile-card__top">
                      <div className="profile-card__avatar">
                        {activeDeveloper.avatar_url ? <img src={activeDeveloper.avatar_url} alt="" /> : <span aria-hidden="true">{initials}</span>}
                      </div>
                      <div>
                        <h2>{activeDeveloper.name}</h2>
                        <p>meowpack / {activeDeveloper.slug}</p>
                      </div>
                    </div>
                    <p className="profile-card__desc">{activeDeveloper.description}</p>
                    <dl>
                      <div>
                        <dt>GitHub</dt>
                        <dd><a href={activeDeveloper.github_profile_url} target="_blank" rel="noreferrer">@{activeDeveloper.github_username}</a></dd>
                      </div>
                      {activeDeveloper.website && (
                        <div>
                          <dt>Website</dt>
                          <dd><a href={activeDeveloper.website} target="_blank" rel="noreferrer">{activeDeveloper.website.replace(/^https:\/\//, '').replace(/\/$/, '')}</a></dd>
                        </div>
                      )}
                      <div>
                        <dt>Joined</dt>
                        <dd>{formatDate(activeDeveloper.created_at)}</dd>
                      </div>
                    </dl>
                    <p className="profile-card__note">This preview updates after you save.</p>
                  </aside>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
