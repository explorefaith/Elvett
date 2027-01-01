import { useEffect, useMemo, useState } from 'react';
import { AppIconImage } from '../components/site/AppBits';
import { AppRowGrid, SectionHead } from '../components/site/collections';
import { SiteDialog } from '../components/site/SiteDialog';
import { SiteReveal } from '../components/site/SiteReveal';
import { VerifiedSeal } from '../components/site/VerifiedSeal';
import { CheckIcon, ChevronRight, CopyIcon, DownloadIcon, ExternalIcon, StarIcon } from '../components/site/Icons';
import {
  androidVersion,
  appDownloadUrl,
  appHref,
  cleanReleaseNotes,
  downloadsOf,
  fetchApplication,
  fetchDiscover,
  fetchReviews,
  fetchScreenshots,
  fetchVersions,
  formatCount,
  formatDate,
  formatSize,
  isDirectApk,
  ratingOf,
  recordAppView,
  usesSampleStats,
  type CatalogApp,
  type CatalogReview,
  type CatalogScreenshot,
  type CatalogVersion,
} from '../lib/catalog';
import { Link } from '../lib/router';
import { GITHUB_REPO_URL } from '../lib/release';

type DetailState = {
  app: CatalogApp | null;
  screenshots: CatalogScreenshot[];
  reviews: CatalogReview[];
  versions: CatalogVersion[];
  related: CatalogApp[];
};

function humanPermission(permission: string): string {
  const tail = permission.split('.').pop() || permission;
  return tail
    .split('_')
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ');
}

export function AppDetailPage({ slug }: { slug: string }) {
  const [state, setState] = useState<DetailState | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setState(null);
    async function load() {
      const app = await fetchApplication(slug);
      if (!active) return;
      if (!app) {
        setLoading(false);
        return;
      }
      // One view per app page load; analytics only, never blocks rendering.
      void recordAppView(app.id);
      const [screenshotsMap, reviews, versions, related] = await Promise.all([
        fetchScreenshots([app.id]),
        fetchReviews(app.id),
        fetchVersions(app.id),
        fetchDiscover({
          section: 'recommended',
          type: app.app_type,
          category: app.category?.slug || null,
          limit: 8,
        }),
      ]);
      if (!active) return;
      setState({
        app,
        screenshots: screenshotsMap[app.id] || [],
        reviews,
        versions,
        related: related.filter((item) => item.id !== app.id).slice(0, 6),
      });
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!state?.app) return;
    document.title = `${state.app.name} — MeowPack`;
    return () => {
      document.title = 'MeowPack — a quieter place for Android';
    };
  }, [state?.app]);

  const app = state?.app;
  const rating = useMemo(() => (app ? ratingOf(app) : null), [app]);
  const downloads = app ? downloadsOf(app) : 0;
  const downloadUrl = app ? appDownloadUrl(app) : null;
  const directApk = app ? isDirectApk(app) : false;

  const copySha = async () => {
    if (!app?.sha256) return;
    try {
      await navigator.clipboard.writeText(app.sha256);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access is optional.
    }
  };

  if (loading) {
    return (
      <div className="as-site as-detail">
        <div className="as-shell">
          <div className="as-detail-loading" aria-hidden="true">
            <span className="as-skeleton as-skeleton--hero" />
            <span className="as-skeleton as-skeleton--line" />
            <span className="as-skeleton as-skeleton--short" />
          </div>
        </div>
      </div>
    );
  }

  if (!app || !state) {
    return (
      <div className="as-site as-detail">
        <div className="as-shell">
          <div className="as-empty">
            <h1>App not found</h1>
            <p>This listing may have moved or been unpublished.</p>
            <div className="as-actions-row">
              <Link to="/apps" className="as-btn as-btn--primary">Browse apps</Link>
              <Link to="/games" className="as-link">Browse games <ChevronRight size={15} /></Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const descriptionParagraphs = app.description
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const releaseNotes = cleanReleaseNotes(app.release_notes, 1200);
  const gallery = state.screenshots;

  return (
    <div className="as-site as-detail">
      <div className="as-shell">
        <nav className="as-detail__crumbs" aria-label="Breadcrumb">
          <Link to="/">MeowPack</Link>
          <ChevronRight size={12} />
          <Link to={app.app_type === 'game' ? '/games' : '/apps'}>
            {app.app_type === 'game' ? 'Games' : 'Apps'}
          </Link>
          <ChevronRight size={12} />
          <span>{app.name}</span>
        </nav>

        <header className="as-detail-hero">
          <div className="as-detail-hero__identity">
            <AppIconImage app={app} size={132} radius={30} className="as-detail-hero__icon" />
            <div className="as-detail-hero__copy">
              <p className="as-eyebrow">{app.category?.name || (app.app_type === 'game' ? 'Game' : 'App')}</p>
              <h1>{app.name}</h1>
              <p className="as-detail-hero__dev">
                {app.developer?.name || 'Independent developer'}
                {app.developer?.verified && <span className="as-verified"><CheckIcon size={12} /> Verified developer</span>}
              </p>
              <p className="as-detail-hero__short">{app.short_description}</p>
              <div className="as-detail-hero__meta">
                {rating && (
                  <span className="as-detail-rating">
                    <span className="as-detail-rating__stars" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <StarIcon key={star} size={15} filled={star <= Math.round(rating.average)} />
                      ))}
                    </span>
                    <strong>{rating.average.toFixed(1)}</strong>
                    <span>{rating.count.toLocaleString()} ratings</span>
                  </span>
                )}
                {downloads > 0 && <span>{formatCount(downloads)} downloads</span>}
                <span>Version {app.version_name}</span>
                {app.min_sdk && <span>{androidVersion(app.min_sdk)}+</span>}
              </div>
            </div>
          </div>

          <div className="as-detail-hero__actions">
            {downloadUrl ? (
              <a
                className="as-btn as-btn--primary as-btn--large"
                href={downloadUrl}
                {...(directApk ? { download: '' } : {})}
                target={directApk ? undefined : '_blank'}
                rel={directApk ? undefined : 'noreferrer'}
              >
                <DownloadIcon size={18} />
                {directApk ? 'Download APK' : 'View release on GitHub'}
              </a>
            ) : (
              <span className="as-note">Download link is not available yet.</span>
            )}
            {app.github_release_url && (
              <a className="as-link" href={app.github_release_url} target="_blank" rel="noreferrer">
                GitHub release
                <ExternalIcon size={14} />
              </a>
            )}
            <button type="button" className="as-link as-linkbtn" onClick={() => setReportOpen(true)}>
              Report app
            </button>
          </div>
          <p className="as-detail-hero__note">
            {formatSize(app.download_size)} · {androidVersion(app.min_sdk)} and newer
            {directApk ? ' · APK served from GitHub Releases' : ''}
            {usesSampleStats(app) ? ' · Includes sample catalogue data' : ''}
          </p>
        </header>

        <section className="as-gallery" aria-label={`${app.name} screenshots`}>
          {gallery.length > 0 ? (
            <div className="as-gallery__track">
              {gallery.map((shot, index) => (
                <figure key={`${shot.url}-${index}`} className="as-gallery__item">
                  <img src={shot.url} alt={shot.alt_text || `${app.name} screenshot ${index + 1}`} loading={index < 2 ? 'eager' : 'lazy'} decoding="async" />
                </figure>
              ))}
            </div>
          ) : app.feature_graphic_url ? (
            <figure className="as-gallery__wide">
              <img src={app.feature_graphic_url} alt={`${app.name} feature artwork`} loading="eager" decoding="async" />
            </figure>
          ) : (
            <div className="as-gallery__preview">
              <AppIconImage app={app} size={96} radius={24} />
              <div>
                <span className="as-gallery__preview-label">App preview</span>
                <strong>{app.name}</strong>
                <p>{app.short_description}</p>
              </div>
            </div>
          )}
        </section>

        <div className="as-detail-grid">
          <div className="as-detail-main">
            <section className="as-detail-block">
              <h2>About this app</h2>
              {descriptionParagraphs.length > 0 ? (
                descriptionParagraphs.map((paragraph, index) => (
                  <p key={index} className="as-detail-paragraph">{paragraph}</p>
                ))
              ) : (
                <p className="as-detail-paragraph">{app.short_description}</p>
              )}
              {app.features && app.features.length > 0 && (
                <ul className="as-feature-facts">
                  {app.features.slice(0, 6).map((feature) => (
                    <li key={feature}>
                      <CheckIcon size={14} />
                      {feature}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {releaseNotes && (
              <section className="as-detail-block">
                <h2>What&apos;s new</h2>
                <p className="as-detail-release-meta">
                  Version {app.version_name}
                  {app.release_date ? ` · ${formatDate(app.release_date)}` : ''}
                </p>
                <p className="as-detail-paragraph as-detail-paragraph--pre">{releaseNotes}</p>
              </section>
            )}

            <section className="as-detail-block" id="reviews">
              <div className="as-reviews-head">
                <h2>Ratings &amp; reviews</h2>
                {rating && (
                  <div className="as-reviews-summary">
                    <strong>{rating.average.toFixed(1)}</strong>
                    <span className="as-reviews-summary__stars" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <StarIcon key={star} size={16} filled={star <= Math.round(rating.average)} />
                      ))}
                    </span>
                    <span>{rating.count.toLocaleString()} ratings</span>
                  </div>
                )}
              </div>
              {usesSampleStats(app) && (
                <p className="as-note">Ratings and reviews marked as sample come from the catalogue&apos;s seeded demo data.</p>
              )}
              {state.reviews.length === 0 ? (
                <p className="as-detail-paragraph">No reviews yet.</p>
              ) : (
                <div className="as-review-list">
                  {state.reviews.map((review) => (
                    <article key={review.id} className="as-review">
                      <div className="as-review__head">
                        <span className="as-review__author">
                          {review.author?.display_name || 'MeowPack user'}
                        </span>
                        <span className="as-review__stars" aria-label={`${review.rating} out of 5`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <StarIcon key={star} size={12} filled={star <= review.rating} />
                          ))}
                        </span>
                        {review.is_demo && <span className="as-review__sample">Sample review</span>}
                        <span className="as-review__date">{formatDate(review.created_at)}</span>
                      </div>
                      {review.title && <h3>{review.title}</h3>}
                      {review.body && <p>{review.body}</p>}
                      {(review.helpful_count ?? 0) > 0 && (
                        <span className="as-review__helpful">{review.helpful_count} found this helpful</span>
                      )}
                      {review.developer_reply && (
                        <div className="as-review__reply">
                          <strong>Developer reply</strong>
                          <p>{review.developer_reply}</p>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {state.versions.length > 1 && (
              <section className="as-detail-block">
                <h2>Version history</h2>
                <ul className="as-version-list">
                  {state.versions.map((version) => (
                    <li key={`${version.version_code}-${version.version_name}`}>
                      <div>
                        <strong>{version.version_name}</strong>
                        {version.is_current && <span className="as-version-current">Current</span>}
                      </div>
                      <span>
                        {formatDate(version.release_date)} · {formatSize(version.download_size)} · {androidVersion(version.min_sdk)}+
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className="as-detail-side">
            <section className="as-info-block">
              <h2>Information</h2>
              <dl className="as-info-list">
                <div>
                  <dt>Developer</dt>
                  <dd>
                    {app.developer?.github_profile_url || app.developer?.website ? (
                      <a href={app.developer.github_profile_url || app.developer.website || '#'} target="_blank" rel="noreferrer">
                        {app.developer?.name || 'Developer'}
                      </a>
                    ) : (
                      app.developer?.name || 'Independent developer'
                    )}
                    {app.developer?.verified && <VerifiedSeal size={14} className="as-seal--after" />}
                  </dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>{app.category?.name || (app.app_type === 'game' ? 'Game' : 'App')}</dd>
                </div>
                <div>
                  <dt>Version</dt>
                  <dd>{app.version_name || '—'}</dd>
                </div>
                <div>
                  <dt>Updated</dt>
                  <dd>{formatDate(app.last_updated_at || app.release_date || app.published_at)}</dd>
                </div>
                <div>
                  <dt>Size</dt>
                  <dd>{formatSize(app.download_size)}</dd>
                </div>
                <div>
                  <dt>Compatibility</dt>
                  <dd>{androidVersion(app.min_sdk)} and newer</dd>
                </div>
                <div>
                  <dt>Package</dt>
                  <dd className="as-mono">{app.package_name || '—'}</dd>
                </div>
                {app.supported_architectures && app.supported_architectures.length > 0 && (
                  <div>
                    <dt>Architectures</dt>
                    <dd>{app.supported_architectures.join(', ')}</dd>
                  </div>
                )}
                {app.privacy_policy_url && (
                  <div>
                    <dt>Privacy policy</dt>
                    <dd>
                      <a href={app.privacy_policy_url} target="_blank" rel="noreferrer">
                        Developer policy
                        <ExternalIcon size={12} />
                      </a>
                    </dd>
                  </div>
                )}
                {app.github_repo_full_name && (
                  <div>
                    <dt>Source</dt>
                    <dd>
                      <a href={`https://github.com/${app.github_repo_full_name}`} target="_blank" rel="noreferrer">
                        {app.github_repo_full_name}
                        <ExternalIcon size={12} />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {app.sha256 && (
              <section className="as-info-block">
                <h2>SHA-256 checksum</h2>
                <div className="as-sha">
                  <code>{app.sha256}</code>
                  <button type="button" className="as-icon-btn" onClick={copySha} aria-label="Copy SHA-256 checksum">
                    {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                  </button>
                </div>
                <p className="as-note">Compare this digest with the APK before installing.</p>
              </section>
            )}

            {app.permissions && app.permissions.length > 0 && (
              <section className="as-info-block">
                <h2>Permissions</h2>
                <details className="as-permissions">
                  <summary>{app.permissions.length} permissions requested</summary>
                  <ul>
                    {app.permissions.map((permission) => (
                      <li key={permission} title={permission}>{humanPermission(permission)}</li>
                    ))}
                  </ul>
                </details>
              </section>
            )}
          </aside>
        </div>

        {state.related.length > 0 && (
          <section className="as-section as-detail-related">
            <SectionHead title="You might also like" seeAllTo={app.app_type === 'game' ? '/games' : '/apps'} />
            <AppRowGrid apps={state.related} />
          </section>
        )}

        <p className="as-detail-footnote">
          Listed on MeowPack from the developer&apos;s public GitHub release. See something wrong? Open an issue on{' '}
          <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">GitHub</a>.
        </p>
      </div>
      {reportOpen && (
        <SiteDialog mode="report" app={{ id: app.id, name: app.name }} onClose={() => setReportOpen(false)} />
      )}
    </div>
  );
}
