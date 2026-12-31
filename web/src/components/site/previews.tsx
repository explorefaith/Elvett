import { useEffect, useState } from 'react';
import { Mark } from '../Mark';
import { appHref, type CatalogApp } from '../../lib/catalog';
import { Link } from '../../lib/router';
import { AppIconImage } from './AppBits';
import { CategoryIcon, CheckIcon, ChevronRight, DownloadIcon, SearchIcon } from './Icons';

type BatteryManagerLike = EventTarget & {
  level: number;
  charging: boolean;
};

function formatClock(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date);
}

function useDeviceStatus() {
  const [time, setTime] = useState(() => formatClock(new Date()));
  const [battery, setBattery] = useState(0.8);
  const [charging, setCharging] = useState(false);

  useEffect(() => {
    const tick = () => setTime(formatClock(new Date()));
    tick();
    const timer = window.setInterval(tick, 10_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof nav.getBattery !== 'function') return;
    let active = true;
    let manager: BatteryManagerLike | null = null;
    const sync = () => {
      if (!active || !manager) return;
      setBattery(Math.min(1, Math.max(0, manager.level)));
      setCharging(Boolean(manager.charging));
    };
    nav
      .getBattery()
      .then((batteryManager) => {
        if (!active) return;
        manager = batteryManager;
        sync();
        batteryManager.addEventListener('levelchange', sync);
        batteryManager.addEventListener('chargingchange', sync);
      })
      .catch(() => {
        // Battery Status API is optional; keep the default indicator.
      });
    return () => {
      active = false;
      if (manager) {
        manager.removeEventListener('levelchange', sync);
        manager.removeEventListener('chargingchange', sync);
      }
    };
  }, []);

  return { time, battery, charging };
}

export function HeroPhone({ apps }: { apps: CatalogApp[] }) {
  const lead = apps[0];
  const rows = apps.slice(1, 9);
  const { time, battery, charging } = useDeviceStatus();
  return (
    <div className="as-phone" aria-label="Preview of the MeowPack Android app">
      <div className="as-phone__frame">
        <div className="as-phone__screen">
          <div className="as-phone__status" aria-hidden="true">
            <span className="as-phone__time">{time}</span>
            <span className="as-phone__island">
              <span className="as-phone__lens" />
            </span>
            <span className="as-phone__status-icons">
              <svg className="as-phone__wifi" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3a4.237 4.237 0 0 0-6 0zm-4-4l2 2a7.074 7.074 0 0 1 10 0l2-2C15.14 9.14 8.87 9.14 5 13z" />
              </svg>
              <svg
                className={`as-phone__battery ${charging ? 'is-charging' : ''}`}
                width="27"
                height="14"
                viewBox="0 0 28 14"
                fill="none"
                aria-hidden="true"
              >
                <rect x="1" y="1.5" width="22" height="11" rx="3.4" stroke="currentColor" strokeWidth="1.4" />
                <path d="M24.8 5.1v3.8c1-.3 1.5-.9 1.5-1.9s-.5-1.6-1.5-1.9Z" fill="currentColor" opacity="0.55" />
                <rect
                  x="3"
                  y="3.5"
                  width={Math.max(2, 18 * Math.min(1, Math.max(0, battery)))}
                  height="7"
                  rx="1.8"
                  fill="currentColor"
                />
              </svg>
            </span>
          </div>

          <div className="as-phone__appbar">
            <span className="as-phone__app-title">
              <Mark className="as-phone__mark" />
              Discover
            </span>
            <span className="as-phone__avatar" aria-hidden="true">
              <img
                src="https://api.dicebear.com/9.x/notionists/png?seed=Maya%20R.&backgroundColor=b6e3f4%2Cc0aede%2Cd1d4f9%2Cffd5dc%2Cffdfbf&radius=50&size=128"
                alt=""
                loading="eager"
                decoding="async"
              />
            </span>
          </div>

          <div className="as-phone__search" aria-hidden="true">
            <SearchIcon size={13} />
            <span>Search apps and games</span>
          </div>

          <div className="as-phone__content">
            {lead ? (
              <Link to={appHref(lead)} className="as-phone__hero" tabIndex={-1}>
                <span className="as-phone__hero-art">
                  {lead.icon_url ? (
                    <img src={lead.icon_url} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <AppIconImage app={lead} size={66} />
                  )}
                </span>
                <span className="as-phone__hero-copy">
                  <span className="as-phone__eyebrow">Featured app</span>
                  <strong>{lead.name}</strong>
                  <span>{lead.short_description}</span>
                </span>
              </Link>
            ) : (
              <div className="as-phone__hero as-phone__hero--loading">
                <span className="as-phone__hero-art">
                  <Mark className="as-phone__hero-mark" />
                </span>
                <span className="as-phone__hero-copy">
                  <span className="as-phone__eyebrow">Featured app</span>
                  <strong>Thoughtful apps, every day</strong>
                  <span>Fresh picks from the MeowPack shelf.</span>
                </span>
              </div>
            )}

            <div className="as-phone__section-title">
              <span>Apps we love</span>
              <em>See All</em>
            </div>
            <div className="as-phone__rows">
              {(rows.length ? rows : Array.from({ length: 8 }, () => null)).map((app, index) =>
                app ? (
                  <Link key={app.id} to={appHref(app)} className="as-phone__row" tabIndex={-1}>
                    <AppIconImage app={app} size={38} />
                    <span className="as-phone__row-text">
                      <strong>{app.name}</strong>
                      <span>{app.category?.name || 'App'}</span>
                    </span>
                    <span className="as-phone__row-get">View</span>
                  </Link>
                ) : (
                  <div key={index} className="as-phone__row as-phone__row--skeleton" aria-hidden="true">
                    <span className="as-phone__skeleton as-phone__skeleton--icon" />
                    <span className="as-phone__row-text">
                      <span className="as-phone__skeleton as-phone__skeleton--line" />
                      <span className="as-phone__skeleton as-phone__skeleton--short" />
                    </span>
                  </div>
                ),
              )}
            </div>
          </div>

          <div className="as-phone__dock" aria-hidden="true">
            {['Discover', 'Search', 'Downloads', 'Profile'].map((label, index) => (
              <span key={label} className={`as-phone__dock-item ${index === 0 ? 'is-active' : ''}`}>
                {index === 0 && (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="8.5" />
                    <path d="m15.4 8.6-1.8 5-5 1.8 1.8-5 5-1.8Z" fill="currentColor" stroke="none" />
                  </svg>
                )}
                {index === 1 && <SearchIcon size={19} />}
                {index === 2 && <DownloadIcon size={19} />}
                {index === 3 && (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8.5" r="3.5" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function StudioPreview() {
  return (
    <div className="as-window" aria-label="Preview of the MeowPack developer studio">
      <div className="as-window__bar" aria-hidden="true">
        <span className="as-window__dots"><i /><i /><i /></span>
        <span className="as-window__url">meowpack.vercel.app/portal</span>
      </div>
      <div className="as-window__body">
        <aside className="as-window__side" aria-hidden="true">
          <span className="as-window__brand">
            <Mark className="as-window__brand-mark" />
            Studio
          </span>
          {['Overview', 'Publish release', 'Listings', 'Reviews', 'Web-to-APK'].map((item, index) => (
            <span key={item} className={`as-window__nav-item ${index === 1 ? 'is-active' : ''}`}>
              {item}
            </span>
          ))}
        </aside>
        <div className="as-window__main">
          <div className="as-window__heading">
            <span>
              <strong>Publish a release</strong>
              <em>Link a public GitHub Release to a listing.</em>
            </span>
            <span className="as-window__badge">Verified flow</span>
          </div>
          <div className="as-window__field" aria-hidden="true">
            <span>GitHub release URL</span>
            <div className="as-window__input">https://github.com/owner/app/releases/tag/v1.4.0</div>
          </div>
          <div className="as-window__checks" aria-hidden="true">
            <span><CheckIcon size={13} /> Repository ownership</span>
            <span><CheckIcon size={13} /> APK asset &amp; checksum</span>
            <span><CheckIcon size={13} /> Manifest &amp; SDK metadata</span>
          </div>
          <div className="as-window__submit" aria-hidden="true">Verify &amp; publish</div>
          <div className="as-window__listing" aria-hidden="true">
            <span className="as-window__listing-icon">
              <Mark className="as-window__listing-mark" />
            </span>
            <span>
              <strong>Your app listing</strong>
              <em>Draft · release details synced from GitHub</em>
            </span>
            <span className="as-window__status">Ready</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BuilderPreview() {
  return (
    <div className="as-builder-card" aria-label="Preview of the ZIP to APK builder">
      <div className="as-builder-card__head">
        <span className="as-builder-card__icon">
          <CategoryIcon name="utilities" size={22} />
        </span>
        <span>
          <strong>Web-to-APK Studio</strong>
          <em>app-source.zip · HTML, CSS, JavaScript</em>
        </span>
        <span className="as-builder-card__chip">ZIP</span>
      </div>
      <div className="as-builder-card__flow" aria-hidden="true">
        <div className="as-builder-card__node is-done">
          <span>1</span>
          <strong>Upload ZIP</strong>
        </div>
        <i />
        <div className="as-builder-card__node is-done">
          <span>2</span>
          <strong>Configure app</strong>
        </div>
        <i />
        <div className="as-builder-card__node is-active">
          <span>3</span>
          <strong>Build APK</strong>
        </div>
        <i />
        <div className="as-builder-card__node">
          <span>4</span>
          <strong>Download</strong>
        </div>
      </div>
      <div className="as-builder-card__log" aria-hidden="true">
        <span>Isolated Android worker</span>
        <span>Gradle assembleRelease</span>
        <span>Signing &amp; artifact packaging</span>
        <span className="as-builder-card__log-done"><CheckIcon size={13} /> APK ready when the build finishes</span>
      </div>
    </div>
  );
}

const WAVE_PATH =
  'M0 58 C24 38 56 38 80 58 S136 78 160 58 S216 38 240 58 S296 78 320 58 S376 38 400 58 S456 78 480 58 S536 38 560 58 S616 78 640 58';

function CategoryWaves() {
  return (
    <span className="as-cat__waves" aria-hidden="true">
      <svg className="as-cat__wave as-cat__wave--fill" viewBox="0 0 640 96" preserveAspectRatio="none">
        <path d={`${WAVE_PATH} L640 96 L0 96 Z`} fill="currentColor" />
      </svg>
      <svg className="as-cat__wave as-cat__wave--line" viewBox="0 0 640 96" preserveAspectRatio="none">
        <path
          d={WAVE_PATH}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

export function CategoryTile({
  label,
  slug,
  kind,
  type,
  count,
  featured = false,
  tone = 1,
}: {
  label: string;
  slug: string;
  kind: string;
  type: 'app' | 'game';
  count?: number;
  featured?: boolean;
  tone?: 1 | 2 | 3 | 4;
}) {
  const href = type === 'game' ? `/games?category=${slug}` : `/apps?category=${slug}`;
  const meta =
    count && count > 0
      ? `${count.toLocaleString()} ${type === 'game' ? (count === 1 ? 'game' : 'games') : count === 1 ? 'app' : 'apps'}`
      : null;
  const className = featured
    ? `as-cat as-cat--featured as-cat--tone-${tone}`
    : 'as-cat as-cat--compact';

  return (
    <Link to={href} className={className}>
      {featured && <span className="as-cat__halo" aria-hidden="true" />}
      {!featured && <CategoryWaves />}
      <span className="as-cat__icon">
        <CategoryIcon name={kind} size={featured ? 26 : 21} />
      </span>
      <span className="as-cat__copy">
        <span className="as-cat__label">{label}</span>
        {meta && <span className="as-cat__meta">{meta}</span>}
      </span>
      <span className="as-cat__arrow" aria-hidden="true">
        <ChevronRight size={featured ? 18 : 15} />
      </span>
      {featured && (
        <span className="as-cat__watermark" aria-hidden="true">
          <CategoryIcon name={kind} size={150} />
        </span>
      )}
    </Link>
  );
}

export function CategoryStrip({ type }: { type: 'app' | 'game' }) {
  const items: { label: string; slug: string; kind: string }[] =
    type === 'game'
      ? [
          { label: 'Puzzle', slug: 'puzzle', kind: 'puzzle' },
          { label: 'Strategy', slug: 'strategy', kind: 'strategy' },
          { label: 'Board & Card', slug: 'board-games', kind: 'board' },
          { label: 'Casual', slug: 'casual', kind: 'games' },
          { label: 'Games', slug: 'games', kind: 'games' },
        ]
      : [
          { label: 'Productivity', slug: 'productivity', kind: 'productivity' },
          { label: 'Tools', slug: 'tools', kind: 'tools' },
          { label: 'Security', slug: 'security', kind: 'security' },
          { label: 'Entertainment', slug: 'entertainment', kind: 'entertainment' },
          { label: 'Social', slug: 'social', kind: 'social' },
          { label: 'Education', slug: 'education', kind: 'education' },
          { label: 'Photography', slug: 'photography', kind: 'photography' },
          { label: 'Lifestyle', slug: 'lifestyle', kind: 'lifestyle' },
        ];
  return (
    <div className="as-cat-strip">
      {items.map((item) => (
        <CategoryTile key={item.label} label={item.label} slug={item.slug} kind={item.kind} type={type} />
      ))}
    </div>
  );
}

export function MiniActionRow() {
  return (
    <div className="as-mini-actions">
      <Link to="/apps" className="as-mini-action">
        Browse all apps
        <ChevronRight size={15} />
      </Link>
      <Link to="/games" className="as-mini-action">
        Browse all games
        <ChevronRight size={15} />
      </Link>
    </div>
  );
}
