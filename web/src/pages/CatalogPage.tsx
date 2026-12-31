import { useEffect, useMemo, useRef, useState } from 'react';
import { AppRow } from '../components/site/collections';
import { SiteReveal } from '../components/site/SiteReveal';
import { ChevronRight, CloseIcon, SearchIcon } from '../components/site/Icons';
import {
  fetchCategories,
  fetchDiscover,
  searchApps,
  type CatalogApp,
  type CatalogCategory,
} from '../lib/catalog';
import { Link } from '../lib/router';

const SECTION_META: Record<string, { title: string; description: string }> = {
  featured: { title: 'Featured apps', description: 'Hand-picked releases chosen by the MeowPack editors.' },
  editors_pick: { title: "Today's picks", description: 'A closer look at apps we are spending time with.' },
  trending: { title: 'Trending apps', description: 'What the MeowPack community is discovering right now.' },
  popular: { title: 'Popular apps', description: 'The apps people reach for most on MeowPack.' },
  recommended: { title: 'Essential Android apps', description: 'Reliable tools and everyday companions.' },
  new: { title: 'New and noteworthy', description: 'Fresh releases that just landed on the shelf.' },
  most_downloaded: { title: 'Most downloaded', description: 'The most downloaded releases across MeowPack.' },
  recently_updated: { title: 'Recently updated', description: 'Apps that shipped meaningful improvements lately.' },
};

function readQuery() {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function CatalogPage({ type }: { type: 'app' | 'game' }) {
  const initial = useMemo(readQuery, []);
  const [section, setSection] = useState(initial.get('section') || '');
  const [category, setCategory] = useState(initial.get('category') || '');
  const [query, setQuery] = useState(initial.get('q') || '');
  const [searchInput, setSearchInput] = useState(initial.get('q') || '');
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [apps, setApps] = useState<CatalogApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const requestRef = useRef(0);

  const pageSize = section && !query && !category ? 48 : 24;

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchInput.trim()), 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    fetchCategories(type).then((list) => {
      if (active) setCategories(list);
    });
    return () => {
      active = false;
    };
  }, [type]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (section) params.set('section', section);
    if (category) params.set('category', category);
    if (query) params.set('q', query);
    const qs = params.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState({}, '', next);
  }, [section, category, query]);

  useEffect(() => {
    const request = ++requestRef.current;
    setLoading(true);
    setHasMore(false);
    async function load() {
      let rows: CatalogApp[];
      if (section && !category && !query) {
        rows = await fetchDiscover({ section, type, limit: pageSize, offset: 0 });
      } else {
        rows = await searchApps({ query, type, category: category || null, limit: pageSize, offset: 0 });
      }
      if (!active || request !== requestRef.current) return;
      setApps(rows);
      setHasMore(rows.length >= pageSize);
      setLoading(false);
    }
    let active = true;
    load();
    return () => {
      active = false;
    };
  }, [type, section, category, query, pageSize]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const offset = apps.length;
    const rows =
      section && !category && !query
        ? await fetchDiscover({ section, type, limit: pageSize, offset })
        : await searchApps({ query, type, category: category || null, limit: pageSize, offset });
    setApps((current) => {
      const seen = new Set(current.map((app) => app.id));
      return [...current, ...rows.filter((app) => !seen.has(app.id))];
    });
    setHasMore(rows.length >= pageSize);
    setLoadingMore(false);
  };

  const activeCategory = categories.find((item) => item.slug === category);
  const meta = section ? SECTION_META[section] : undefined;
  const heading =
    activeCategory?.name ||
    meta?.title ||
    (query ? `Results for “${query}”` : type === 'game' ? 'Games' : 'Apps');
  const description =
    activeCategory?.description ||
    meta?.description ||
    (query
      ? 'Matches across the MeowPack catalogue.'
      : type === 'game'
        ? 'Independent games, from quick puzzles to long adventures.'
        : 'Thoughtfully made Android apps, from everyday tools to quiet essentials.');

  const clearFilters = () => {
    setSection('');
    setCategory('');
    setSearchInput('');
    setQuery('');
  };

  return (
    <div className="as-site as-catalog">
      <div className="as-shell">
        <header className="as-catalog__head">
          <Link to="/" className="as-back-link">
            MeowPack
            <ChevronRight size={13} />
            {type === 'game' ? 'Games' : 'Apps'}
          </Link>
          <h1>{heading}</h1>
          <p>{description}</p>
        </header>

        <div className="as-filters">
          <div className="as-catalog-search">
            <SearchIcon size={18} />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={type === 'game' ? 'Search games' : 'Search apps'}
              aria-label={type === 'game' ? 'Search games' : 'Search apps'}
            />
            {searchInput && (
              <button type="button" className="as-icon-btn" onClick={() => setSearchInput('')} aria-label="Clear search">
                <CloseIcon size={16} />
              </button>
            )}
          </div>
          <div className="as-chips" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={`as-chip ${!category && !section ? 'is-active' : ''}`}
              onClick={() => {
                setCategory('');
                setSection('');
              }}
            >
              All
            </button>
            {categories
              .filter((item) => (item.app_count ?? 0) > 0)
              .map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  className={`as-chip ${category === item.slug ? 'is-active' : ''}`}
                  onClick={() => {
                    setCategory(item.slug === category ? '' : item.slug);
                    setSection('');
                  }}
                >
                  {item.name}
                  {typeof item.app_count === 'number' && <span>{item.app_count}</span>}
                </button>
              ))}
          </div>
          {(section || category || query) && (
            <button type="button" className="as-clear" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>

        {loading ? (
          <div className="as-catalog__grid" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="as-skeleton-row">
                <span className="as-skeleton as-skeleton--icon" />
                <span className="as-skeleton-row__lines">
                  <span className="as-skeleton as-skeleton--line" />
                  <span className="as-skeleton as-skeleton--short" />
                </span>
              </div>
            ))}
          </div>
        ) : apps.length === 0 ? (
          <div className="as-empty">
            <h2>Nothing here yet</h2>
            <p>
              {category || section || query
                ? 'No published listings match this view right now. Try another category or browse the full catalogue.'
                : 'Published apps will appear here as developers release them.'}
            </p>
            <div className="as-actions-row">
              <button type="button" className="as-btn as-btn--primary" onClick={clearFilters}>
                Browse all {type === 'game' ? 'games' : 'apps'}
              </button>
              <Link to={type === 'game' ? '/apps' : '/games'} className="as-link">
                Switch to {type === 'game' ? 'Apps' : 'Games'}
                <ChevronRight size={15} />
              </Link>
            </div>
          </div>
        ) : (
          <>
            <p className="as-result-count">
              {apps.length}
              {hasMore ? '+' : ''} {type === 'game' ? 'games' : 'apps'}
            </p>
            <div className="as-catalog__grid">
              {apps.map((app, index) => (
                <SiteReveal key={app.id} delay={Math.min(index * 18, 160)}>
                  <AppRow app={app} />
                </SiteReveal>
              ))}
            </div>
            {hasMore && (
              <div className="as-load-more">
                <button type="button" className="as-btn as-btn--secondary" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
