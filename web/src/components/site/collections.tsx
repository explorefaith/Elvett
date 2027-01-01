import { useRef, type ReactNode } from 'react';
import {
  androidVersion,
  appHref,
  downloadsOf,
  formatCount,
  formatSize,
  ratingOf,
  type CatalogApp,
  type CatalogScreenshot,
} from '../../lib/catalog';
import { Link } from '../../lib/router';
import { RatingLine, AppIconImage } from './AppBits';
import { ChevronLeft, ChevronRight, StarIcon } from './Icons';
import { SiteReveal } from './SiteReveal';
import { VerifiedSeal } from './VerifiedSeal';

export function SectionHead({
  title,
  description,
  seeAllTo,
  seeAllLabel = 'See All',
  id,
}: {
  title: string;
  description?: string;
  seeAllTo?: string;
  seeAllLabel?: string;
  id?: string;
}) {
  return (
    <div className="as-section-head" id={id}>
      <div>
        <h2 className="as-section-head__title">{title}</h2>
        {description && <p className="as-section-head__sub">{description}</p>}
      </div>
      {seeAllTo && (
        <Link to={seeAllTo} className="as-see-all">
          {seeAllLabel}
          <ChevronRight size={15} />
        </Link>
      )}
    </div>
  );
}

export function AppRow({ app, showCategory = true }: { app: CatalogApp; showCategory?: boolean }) {
  const rating = ratingOf(app);
  const downloads = downloadsOf(app);
  return (
    <Link to={appHref(app)} className="as-app-row">
      <AppIconImage app={app} size={62} />
      <span className="as-app-row__body">
        <span className="as-app-row__title">{app.name}</span>
        <span className="as-app-row__sub">
          {showCategory ? (
            <>
              {app.category?.name || (app.app_type === 'game' ? 'Game' : 'App')}
              {app.developer?.name ? (
                <>
                  {' · '}
                  {app.developer.name}
                  {app.developer.verified && <VerifiedSeal size={12} className="as-seal--inline" />}
                </>
              ) : null}
            </>
          ) : (
            <>
              {app.developer?.name}
              {app.developer?.verified && <VerifiedSeal size={12} className="as-seal--inline" />}
            </>
          )}
        </span>
      </span>
      <span className="as-app-row__meta">
        {rating ? (
          <RatingLine app={app} compact />
        ) : downloads > 0 ? (
          <span className="as-app-row__downloads">{formatCount(downloads)} downloads</span>
        ) : null}
        <span className="as-app-row__action">View</span>
      </span>
    </Link>
  );
}

export function AppRowGrid({ apps, showCategory = true }: { apps: CatalogApp[]; showCategory?: boolean }) {
  if (!apps.length) return null;
  return (
    <div className="as-app-row-grid">
      {apps.map((app, index) => (
        <SiteReveal key={app.id} delay={Math.min(index * 25, 180)}>
          <AppRow app={app} showCategory={showCategory} />
        </SiteReveal>
      ))}
    </div>
  );
}

export function AppShowcaseCard({ app }: { app: CatalogApp }) {
  return (
    <Link to={appHref(app)} className="as-showcase-card">
      <span className="as-showcase-card__art">
        {app.feature_graphic_url ? (
          <img src={app.feature_graphic_url} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="as-showcase-card__art-fallback">
            <AppIconImage app={app} size={104} />
          </span>
        )}
      </span>
      <span className="as-showcase-card__row">
        <AppIconImage app={app} size={52} />
        <span className="as-showcase-card__text">
          <strong>{app.name}</strong>
          <span>{app.category?.name || (app.app_type === 'game' ? 'Game' : 'App')}</span>
        </span>
        <span className="as-showcase-card__get">View</span>
      </span>
      <span className="as-showcase-card__desc">{app.short_description}</span>
      <span className="as-showcase-card__meta">
        <RatingLine app={app} compact />
      </span>
    </Link>
  );
}

export function Carousel({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollBy = (direction: 1 | -1) => {
    const node = trackRef.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(280, node.clientWidth * 0.72), behavior: 'smooth' });
  };
  return (
    <div className="as-carousel" role="region" aria-label={label}>
      <div className="as-carousel__track" ref={trackRef}>
        {children}
      </div>
      <div className="as-carousel__controls" aria-hidden="true">
        <button type="button" className="as-carousel__btn" onClick={() => scrollBy(-1)} tabIndex={-1} aria-label="Scroll left">
          <ChevronLeft size={17} />
        </button>
        <button type="button" className="as-carousel__btn" onClick={() => scrollBy(1)} tabIndex={-1} aria-label="Scroll right">
          <ChevronRight size={17} />
        </button>
      </div>
    </div>
  );
}

export function GameCard({ app }: { app: CatalogApp }) {
  return (
    <Link to={appHref(app)} className="as-game-card">
      <span className="as-game-card__art">
        {app.feature_graphic_url ? (
          <img src={app.feature_graphic_url} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="as-game-card__art-fallback">
            <AppIconImage app={app} size={96} />
          </span>
        )}
        <span className="as-game-card__shade" />
      </span>
      <span className="as-game-card__row">
        <AppIconImage app={app} size={52} />
        <span className="as-game-card__text">
          <strong>{app.name}</strong>
          <span>{app.category?.name || 'Game'}</span>
        </span>
        <span className="as-game-card__get">View</span>
      </span>
    </Link>
  );
}

export function FeaturedStory({
  app,
  screenshot,
  reverse = false,
  label,
}: {
  app: CatalogApp;
  screenshot?: CatalogScreenshot;
  reverse?: boolean;
  label?: string;
}) {
  const rating = ratingOf(app);
  const downloads = downloadsOf(app);
  const visualSrc = screenshot?.url || app.feature_graphic_url || '';
  return (
    <SiteReveal as="article" className={`as-feature ${reverse ? 'as-feature--reverse' : ''}`.trim()}>
      <div className="as-feature__visual">
        <div className="as-feature__panel">
          {visualSrc ? (
            <img
              className={screenshot ? 'as-feature__shot' : 'as-feature__art'}
              src={visualSrc}
              alt={screenshot?.alt_text || `${app.name} artwork`}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="as-feature__fallback">
              <AppIconImage app={app} size={128} />
              <span>{app.name}</span>
            </div>
          )}
        </div>
        <div className="as-feature__badge">
          <AppIconImage app={app} size={78} />
        </div>
      </div>
      <div className="as-feature__copy">
        {label && <p className="as-eyebrow">{label}</p>}
        <h3 className="as-feature__title">{app.name}</h3>
        <p className="as-feature__dev">
          {app.developer?.name || 'Independent developer'}
          {app.developer?.verified && <VerifiedSeal size={14} className="as-seal--after" />}
          {app.category?.name ? ` · ${app.category.name}` : ''}
        </p>
        <p className="as-feature__desc">{app.featured_description || app.short_description}</p>
        <div className="as-feature__meta">
          {rating && (
            <span className="as-feature__stat">
              <span className="as-feature__stars" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((star) => (
                  <StarIcon key={star} size={13} filled={star <= Math.round(rating.average)} />
                ))}
              </span>
              {rating.average.toFixed(1)} · {rating.count.toLocaleString()} ratings
            </span>
          )}
          {downloads > 0 && <span className="as-feature__stat">{formatCount(downloads)} downloads</span>}
          {app.version_name && <span className="as-feature__stat">Version {app.version_name}</span>}
          {app.min_sdk && <span className="as-feature__stat">{androidVersion(app.min_sdk)}+</span>}
        </div>
        <div className="as-feature__actions">
          <Link to={appHref(app)} className="as-btn as-btn--primary">
            View App
          </Link>
          <span className="as-feature__size">{formatSize(app.download_size)}</span>
        </div>
      </div>
    </SiteReveal>
  );
}
