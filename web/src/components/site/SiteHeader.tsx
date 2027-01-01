import { useEffect, useMemo, useRef, useState } from 'react';
import { Mark } from '../Mark';
import { Link, navigate, usePathname } from '../../lib/router';
import { searchApps, type CatalogApp, appHref, ratingOf } from '../../lib/catalog';
import { usePreviewRelease } from '../../lib/release';
import { supabase } from '../../lib/supabase';
import { forgetAdminProbe, isSignedInAdmin } from '../../admin/api';
import { AppIconImage, RatingLine } from './AppBits';
import { CloseIcon, DownloadIcon, MenuIcon, SearchIcon } from './Icons';
import { VerifiedSeal } from './VerifiedSeal';

const NAV_LINKS = [
  { label: 'Discover', to: '/#discover' },
  { label: 'Apps', to: '/apps' },
  { label: 'Games', to: '/games' },
  { label: 'Publishing', to: '/#publishing' },
  { label: 'Developers', to: '/#developers' },
];

export function SiteHeader() {
  const release = usePreviewRelease();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      isSignedInAdmin().then((value) => {
        if (active) setIsAdmin(value);
      });
    };
    refresh();
    const { data } = supabase.auth.onAuthStateChange(() => {
      forgetAdminProbe();
      refresh();
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen && !searchOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, searchOpen]);

  const closeSearch = () => setSearchOpen(false);

  return (
    <>
      <header className="as-nav">
        <div className="as-nav__inner as-shell">
          <Link className="as-brand" to="/" aria-label="MeowPack home">
            <Mark className="as-brand__mark" />
            <span>MeowPack</span>
          </Link>

          <nav className="as-nav__links" aria-label="Main navigation">
            {NAV_LINKS.map((item) => (
              <Link key={item.label} to={item.to} className="as-nav__link">
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="as-nav__actions">
            <button type="button" className="as-icon-btn" aria-label="Search apps and games" onClick={() => setSearchOpen(true)}>
              <SearchIcon size={19} />
            </button>
            {isAdmin && (
              <Link to="/admin" className="as-nav__admin">
                Admin
              </Link>
            )}
            <Link to="/portal/signin" className="as-nav__signin">
              Developer Sign In
            </Link>
            <a className="as-btn as-btn--primary as-btn--small" href={release.apkUrl} download={release.apkName}>
              Download MeowPack
            </a>
          </div>

          <div className="as-nav__compact-actions">
            <button type="button" className="as-icon-btn" aria-label="Search apps and games" onClick={() => setSearchOpen(true)}>
              <SearchIcon size={20} />
            </button>
            <button
              type="button"
              className="as-icon-btn"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="as-mobile-menu"
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <CloseIcon size={21} /> : <MenuIcon size={21} />}
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div id="as-mobile-menu" className="as-mobile-menu" role="dialog" aria-label="Menu">
          <nav className="as-mobile-menu__links" aria-label="Mobile navigation">
            {NAV_LINKS.map((item) => (
              <Link key={item.label} to={item.to} className="as-mobile-menu__link" onClick={() => setMenuOpen(false)}>
                {item.label}
              </Link>
            ))}
            <Link to="/portal/signin" className="as-mobile-menu__link" onClick={() => setMenuOpen(false)}>
              Developer Sign In
            </Link>
            <Link to="/portal" className="as-mobile-menu__link" onClick={() => setMenuOpen(false)}>
              Developer Studio
            </Link>
            {isAdmin && (
              <Link to="/admin" className="as-mobile-menu__link" onClick={() => setMenuOpen(false)}>
                Admin panel
              </Link>
            )}
          </nav>
          <a
            className="as-btn as-btn--primary as-btn--full"
            href={release.apkUrl}
            download={release.apkName}
            onClick={() => setMenuOpen(false)}
          >
            <DownloadIcon size={17} />
            Download MeowPack {release.version}
          </a>
        </div>
      )}

      {searchOpen && <SearchOverlay onClose={closeSearch} />}
    </>
  );
}

function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CatalogApp[]>([]);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const trimmed = useMemo(() => query.trim(), [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      searchApps({ query: trimmed, limit: 8 })
        .then((apps) => {
          if (!active) return;
          setResults(apps);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, trimmed ? 180 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const openApp = (app: CatalogApp) => {
    onClose();
    navigate(appHref(app));
  };

  return (
    <div className="as-search" role="dialog" aria-modal="true" aria-label="Search MeowPack">
      <button type="button" className="as-search__backdrop" aria-label="Close search" onClick={onClose} />
      <div className="as-search__panel">
        <div className="as-search__bar">
          <SearchIcon size={20} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search apps, games and developers"
            aria-label="Search apps, games and developers"
            autoComplete="off"
          />
          <button type="button" className="as-icon-btn" onClick={onClose} aria-label="Close search">
            <CloseIcon size={19} />
          </button>
        </div>

        <div className="as-search__body">
          {!trimmed && <p className="as-search__label">Browse the catalogue</p>}
          {trimmed && !loading && results.length > 0 && (
            <p className="as-search__label">{results.length} {results.length === 1 ? 'result' : 'results'} for “{trimmed}”</p>
          )}
          {loading && results.length === 0 && <p className="as-search__empty">Searching…</p>}
          {!loading && results.length === 0 && (
            <div className="as-search__empty">
              <strong>No matches found</strong>
              <span>Try a shorter name, or browse Apps and Games from the navigation.</span>
            </div>
          )}
          <ul className="as-search__results">
            {results.map((app) => (
              <li key={app.id}>
                <button type="button" className="as-search__result" onClick={() => openApp(app)}>
                  <AppIconImage app={app} size={52} />
                  <span className="as-search__result-text">
                    <strong>{app.name}</strong>
                    <span>
                      {app.category?.name || (app.app_type === 'game' ? 'Game' : 'App')}
                      {app.developer?.name ? (
                        <>
                          {' · '}
                          {app.developer.name}
                          {app.developer.verified && <VerifiedSeal size={12} className="as-seal--inline" />}
                        </>
                      ) : null}
                    </span>
                  </span>
                  {ratingOf(app) && <RatingLine app={app} compact />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
