import { useEffect, useMemo, useState } from 'react';
import { Mark } from '../components/Mark';
import {
  AppRowGrid,
  AppShowcaseCard,
  Carousel,
  FeaturedStory,
  GameCard,
  SectionHead,
} from '../components/site/collections';
import {
  BuilderPreview,
  CategoryTile,
  HeroPhone,
  StudioPreview,
} from '../components/site/previews';
import { SiteReveal } from '../components/site/SiteReveal';
import { ArrowRightIcon, CheckIcon, ChevronRight, DownloadIcon, WorkflowIcon } from '../components/site/Icons';
import {
  fetchCategories,
  fetchDiscover,
  fetchScreenshots,
  searchApps,
  type CatalogApp,
  type CatalogCategory,
  type CatalogScreenshot,
} from '../lib/catalog';
import { Link } from '../lib/router';
import { formatFileSize, usePreviewRelease } from '../lib/release';

type HomeData = {
  featuredApps: CatalogApp[];
  featuredAll: CatalogApp[];
  editors: CatalogApp[];
  trending: CatalogApp[];
  essential: CatalogApp[];
  newApps: CatalogApp[];
  updated: CatalogApp[];
  popularGames: CatalogApp[];
  featuredGames: CatalogApp[];
  newGames: CatalogApp[];
  trendingGames: CatalogApp[];
  offlineGames: CatalogApp[];
  categories: CatalogCategory[];
  screenshots: Record<string, CatalogScreenshot[]>;
};

type PosterCategory = {
  label: string;
  slug: string;
  kind: string;
  type: 'app' | 'game';
  count: number;
  featured?: boolean;
  tone?: 1 | 2 | 3 | 4;
};

const CATEGORY_KINDS: Record<string, string> = {
  productivity: 'productivity',
  tools: 'tools',
  security: 'security',
  emulators: 'tools',
  development: 'tools',
  education: 'education',
  photography: 'photography',
  design: 'photography',
  'music-audio': 'music',
  'video-editing': 'entertainment',
  entertainment: 'entertainment',
  news: 'entertainment',
  social: 'social',
  communication: 'communication',
  'health-fitness': 'lifestyle',
  lifestyle: 'lifestyle',
  weather: 'lifestyle',
  'travel-navigation': 'lifestyle',
  finance: 'lifestyle',
  shopping: 'lifestyle',
  personalization: 'personalization',
  puzzle: 'puzzle',
  strategy: 'strategy',
  'board-games': 'board',
  casual: 'games',
  simulation: 'games',
  games: 'games',
  'role-playing': 'adventure',
  racing: 'racing',
  action: 'action',
  adventure: 'adventure',
};

const HOME_CATEGORY_SLUGS = ['tools', 'music-audio', 'personalization', 'productivity'];

const FALLBACK_CATEGORIES: PosterCategory[] = [
  { label: 'Tools', slug: 'tools', kind: 'tools', type: 'app', count: 0 },
  { label: 'Music & Audio', slug: 'music-audio', kind: 'music', type: 'app', count: 0 },
  { label: 'Personalization', slug: 'personalization', kind: 'personalization', type: 'app', count: 0 },
  { label: 'Productivity', slug: 'productivity', kind: 'productivity', type: 'app', count: 0 },
];

function posterCategory(category: CatalogCategory): PosterCategory {
  return {
    label: category.name,
    slug: category.slug,
    kind: CATEGORY_KINDS[category.slug] ?? (category.app_type === 'game' ? 'games' : 'tools'),
    type: category.app_type === 'game' ? 'game' : 'app',
    count: category.app_count ?? 0,
  };
}

function withSpotlights(spotlight: PosterCategory[], regular: PosterCategory[]): PosterCategory[] {
  return [
    ...spotlight.slice(0, 4).map((item, index) => ({
      ...item,
      featured: true,
      tone: (index + 1) as 1 | 2 | 3 | 4,
    })),
    ...regular.map((item) => ({ ...item, featured: false })),
  ];
}

function posterFor(categories: CatalogCategory[]): PosterCategory[] {
  const live = categories.filter((category) => (category.app_count ?? 0) > 0);
  if (live.length === 0) {
    return withSpotlights(FALLBACK_CATEGORIES, []);
  }
  const bySlug = new Map(live.map((category) => [category.slug, category]));
  const selected = HOME_CATEGORY_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (category): category is CatalogCategory => Boolean(category),
  );
  if (selected.length === 0) {
    return withSpotlights(FALLBACK_CATEGORIES, []);
  }
  return withSpotlights(selected.map(posterCategory), []);
}

export function HomePage() {
  const release = usePreviewRelease();
  const [data, setData] = useState<HomeData | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const [
        featuredApps,
        featuredAll,
        editors,
        trending,
        essential,
        newApps,
        updated,
        popularGames,
        featuredGames,
        newGames,
        trendingGames,
        offlineGames,
        categories,
      ] = await Promise.all([
        fetchDiscover({ section: 'featured', type: 'app', limit: 8 }),
        fetchDiscover({ section: 'featured', limit: 6 }),
        fetchDiscover({ section: 'editors_pick', type: 'app', limit: 10 }),
        fetchDiscover({ section: 'trending', type: 'app', limit: 10 }),
        fetchDiscover({ section: 'recommended', type: 'app', limit: 10 }),
        fetchDiscover({ section: 'new', type: 'app', limit: 8 }),
        fetchDiscover({ section: 'recently_updated', type: 'app', limit: 8 }),
        fetchDiscover({ section: 'popular', type: 'game', limit: 10 }),
        fetchDiscover({ section: 'featured', type: 'game', limit: 4 }),
        fetchDiscover({ section: 'new', type: 'game', limit: 8 }),
        fetchDiscover({ section: 'trending', type: 'game', limit: 8 }),
        searchApps({ query: 'offline', type: 'game', limit: 8 }),
        fetchCategories(),
      ]);
      const showcaseIds = [...editors.slice(0, 2), ...featuredAll.slice(0, 2), ...featuredApps.slice(0, 1)]
        .map((app) => app.id)
        .filter(Boolean);
      const screenshots = await fetchScreenshots([...new Set(showcaseIds)]);
      if (!active) return;
      setData({
        featuredApps,
        featuredAll,
        editors,
        trending,
        essential,
        newApps,
        updated,
        popularGames,
        featuredGames,
        newGames,
        trendingGames,
        offlineGames,
        categories,
        screenshots,
      });
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const phoneApps = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    return [...data.featuredApps, ...data.featuredAll].filter((app) => {
      if (seen.has(app.id)) return false;
      seen.add(app.id);
      return true;
    }).slice(0, 10);
  }, [data]);

  const todayPicks = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    return [...data.editors, ...data.featuredAll, ...data.featuredApps].filter((app) => {
      if (seen.has(app.id)) return false;
      seen.add(app.id);
      return true;
    }).slice(0, 2);
  }, [data]);

  const gameHero = data ? data.featuredGames[0] || data.popularGames[0] : undefined;
  const gameTop = data ? [gameHero, ...data.popularGames].filter((app, index, list): app is CatalogApp => Boolean(app) && list.findIndex((item) => item?.id === app?.id) === index).slice(0, 3) : [];
  const categories = posterFor(data?.categories ?? []);

  return (
    <div className="as-site">
      {/* Hero ------------------------------------------------------------- */}
      <section className="as-hero" aria-labelledby="hero-title">
        <div className="as-shell as-hero__grid">
          <div className="as-hero__copy">
            <p className="as-eyebrow as-hero__eyebrow">MeowPack for Android</p>
            <h1 id="hero-title" className="as-hero__title">
              A quieter shelf for Android.
            </h1>
            <p className="as-hero__lede">
              Discover thoughtfully curated apps and games. Explore releases, meet developers, and download the apps
              worth your time.
            </p>
            <div className="as-hero__actions">
              <Link to="/apps" className="as-btn as-btn--primary as-btn--large">
                Explore Apps
              </Link>
              <a className="as-btn as-btn--secondary as-btn--large" href={release.apkUrl} download={release.apkName}>
                <DownloadIcon size={17} />
                Download MeowPack
              </a>
            </div>
            <p className="as-hero__meta">
              <span>Version {release.version}</span>
              <span>{formatFileSize(release.size)}</span>
              <span>Android 8.0 and newer</span>
              <span>SHA-256 verified releases</span>
            </p>
          </div>
          <div className="as-hero__visual">
            <HeroPhone apps={phoneApps} />
          </div>
        </div>
      </section>

      {/* Discover --------------------------------------------------------- */}
      <section className="as-section" id="discover" aria-labelledby="discover-title">
        <div className="as-shell">
          <SiteReveal>
            <div className="as-intro">
              <p className="as-eyebrow">Discover</p>
              <h2 id="discover-title" className="as-intro__title">
                Apps worth your time.
              </h2>
              <p className="as-intro__lede">
                Editorial picks, new releases and quiet favourites — drawn from the live MeowPack catalogue and the
                developers who publish on it.
              </p>
            </div>
          </SiteReveal>

          {todayPicks.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="Today&rsquo;s picks"
                description="A closer look at the apps we are spending time with."
                seeAllTo="/apps?section=editors_pick"
              />
              <div className="as-feature-stack">
                {todayPicks.map((app, index) => (
                  <FeaturedStory
                    key={app.id}
                    app={app}
                    screenshot={data?.screenshots[app.id]?.[0]}
                    reverse={index % 2 === 1}
                    label={index === 0 ? "Today's pick" : "Editors' pick"}
                  />
                ))}
              </div>
            </div>
          )}

          {data && data.featuredApps.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="Apps we love"
                description="Well-made Android apps that earn a place on your home screen."
                seeAllTo="/apps?section=featured"
              />
              <Carousel label="Apps we love">
                {data.featuredApps.map((app) => (
                  <AppShowcaseCard key={app.id} app={app} />
                ))}
              </Carousel>
            </div>
          )}

          {data && data.trending.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="Trending apps"
                description="What the MeowPack community is discovering right now."
                seeAllTo="/apps?section=trending"
              />
              <AppRowGrid apps={data.trending.slice(0, 8)} />
            </div>
          )}

          {data && data.essential.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="Essential Android apps"
                description="Reliable tools and everyday companions, ready when you need them."
                seeAllTo="/apps?section=recommended"
              />
              <AppRowGrid apps={data.essential.slice(0, 8)} />
            </div>
          )}

          {data && data.popularGames.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="Popular games"
                description="Immersive worlds and quick sessions from independent studios."
                seeAllTo="/games?section=popular"
              />
              <Carousel label="Popular games">
                {data.popularGames.slice(0, 8).map((app) => (
                  <GameCard key={app.id} app={app} />
                ))}
              </Carousel>
            </div>
          )}

          {data && data.newApps.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="New and noteworthy"
                description="Fresh releases that just landed on the shelf."
                seeAllTo="/apps?section=new"
              />
              <AppRowGrid apps={data.newApps.slice(0, 6)} />
            </div>
          )}

          {data && data.updated.length > 0 && (
            <div className="as-block">
              <SectionHead
                title="Recently updated"
                description="Apps that shipped meaningful improvements lately."
                seeAllTo="/apps?section=recently_updated"
              />
              <AppRowGrid apps={data.updated.slice(0, 6)} />
            </div>
          )}

          {!data && (
            <div className="as-loading-lines" aria-hidden="true">
              <span /><span /><span />
            </div>
          )}
        </div>
      </section>

      {/* Games ------------------------------------------------------------ */}
      {data && (gameHero || data.popularGames.length > 0) && (
        <section className="as-section as-section--ice" id="games" aria-labelledby="games-title">
          <div className="as-shell">
            <SiteReveal>
              <div className="as-intro">
                <p className="as-eyebrow">Games</p>
                <h2 id="games-title" className="as-intro__title">
                  Play something memorable.
                </h2>
                <p className="as-intro__lede">
                  Strategy, puzzles, board games and open worlds. Independent games with careful craft and no noise.
                </p>
              </div>
            </SiteReveal>

            {gameHero && (
              <SiteReveal>
                <Link to={`/app/${encodeURIComponent(gameHero.slug || gameHero.id)}`} className="as-game-hero">
                  <span className="as-game-hero__art">
                    {gameHero.feature_graphic_url ? (
                      <img src={gameHero.feature_graphic_url} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <span className="as-game-hero__fallback">
                        <span style={{ fontSize: 96 }} aria-hidden="true">🎮</span>
                      </span>
                    )}
                    <span className="as-game-hero__shade" />
                  </span>
                  <span className="as-game-hero__copy">
                    <span className="as-eyebrow as-eyebrow--light">Featured game</span>
                    <strong>{gameHero.name}</strong>
                    <span>{gameHero.short_description}</span>
                    <span className="as-game-hero__cta">
                      View Game
                      <ChevronRight size={16} />
                    </span>
                  </span>
                </Link>
              </SiteReveal>
            )}

            {gameTop.length > 0 && (
              <div className="as-block">
                <SectionHead
                  title="Featured games"
                  description="Hand-picked games for a quiet evening or a long commute."
                  seeAllTo="/games?section=featured"
                />
                <div className="as-game-grid">
                  {gameTop.map((app) => (
                    <GameCard key={app.id} app={app} />
                  ))}
                </div>
              </div>
            )}

            {data.newGames.length > 0 && (
              <div className="as-block">
                <SectionHead
                  title="New releases"
                  description="Recently published games on MeowPack."
                  seeAllTo="/games?section=new"
                />
                <AppRowGrid apps={data.newGames.slice(0, 6)} />
              </div>
            )}

            {data.trendingGames.length > 0 && (
              <div className="as-block">
                <SectionHead
                  title="Trending games"
                  description="The games people are playing and talking about."
                  seeAllTo="/games?section=trending"
                />
                <AppRowGrid apps={data.trendingGames.slice(0, 6)} />
              </div>
            )}

            {data.offlineGames.length > 0 && (
              <div className="as-block">
                <SectionHead
                  title="Offline games"
                  description="Games that keep working when the signal drops."
                  seeAllTo="/games?q=offline"
                />
                <AppRowGrid apps={data.offlineGames.slice(0, 6)} />
              </div>
            )}

          </div>
        </section>
      )}

      {/* Categories ------------------------------------------------------- */}
      <section className="as-section as-categories" id="categories" aria-labelledby="categories-title">
        <div className="as-shell">
          <div className="as-categories__head">
            <SiteReveal>
              <div className="as-intro as-categories__intro">
                <p className="as-eyebrow">Browse</p>
                <h2 id="categories-title" className="as-intro__title">
                  Browse by category.
                </h2>
                <p className="as-intro__lede">
                  From focus tools to puzzle games, start with the kind of app you are looking for.
                </p>
              </div>
            </SiteReveal>
            <SiteReveal delay={80}>
              <div className="as-categories__aside">
                <span className="as-categories__count">
                  <strong>{categories.length}</strong> {categories.length === 1 ? 'category' : 'categories'}
                </span>
                <div className="as-categories__links">
                  <Link to="/apps" className="as-categories__link">
                    All apps
                    <ChevronRight size={14} />
                  </Link>
                  <Link to="/games" className="as-categories__link">
                    All games
                    <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            </SiteReveal>
          </div>
          <SiteReveal delay={120}>
            <div className="as-cat-grid">
              {categories.map((item) => (
                <CategoryTile
                  key={`${item.label}-${item.slug}`}
                  label={item.label}
                  slug={item.slug}
                  kind={item.kind}
                  type={item.type}
                  count={item.count}
                  featured={item.featured}
                  tone={item.tone}
                />
              ))}
            </div>
          </SiteReveal>
        </div>
      </section>

      {/* Publishing ------------------------------------------------------- */}
      <section className="as-section as-section--ice" id="publishing" aria-labelledby="publishing-title">
        <div className="as-shell as-split">
          <SiteReveal className="as-split__copy">
            <p className="as-eyebrow">For developers</p>
            <h2 id="publishing-title" className="as-headline">
              Your creation deserves a place.
            </h2>
            <p className="as-lede">
              Publish Android applications and games on MeowPack. Connect a public GitHub Release and the developer
              studio handles verification, listing details and release history — no private APK uploads.
            </p>
            <ul className="as-check-list">
              {[
                'Publish APK releases from public GitHub repositories',
                'Manage releases and update listing details',
                'Manage application listings, icons and descriptions',
                'Share a public developer profile',
                'Track downloads and discoverability',
                'Answer reviews from people using your app',
                'Keep a clear version history for every release',
              ].map((item) => (
                <li key={item}>
                  <span className="as-check-list__icon">
                    <CheckIcon size={14} />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <div className="as-actions-row">
              <Link to="/portal" className="as-btn as-btn--primary">
                Start Publishing
                <ArrowRightIcon size={16} />
              </Link>
              <Link to="/portal/signin" className="as-link">
                Developer Sign In
                <ChevronRight size={15} />
              </Link>
            </div>
          </SiteReveal>
          <SiteReveal className="as-split__visual" delay={80}>
            <StudioPreview />
          </SiteReveal>
        </div>
      </section>

      {/* ZIP to APK Builder ---------------------------------------------- */}
      <section className="as-section" id="builder" aria-labelledby="builder-title">
        <div className="as-shell as-split as-split--reverse">
          <SiteReveal className="as-split__copy">
            <p className="as-eyebrow">ZIP to APK Builder</p>
            <h2 id="builder-title" className="as-headline">
              From web game to Android app.
            </h2>
            <p className="as-lede">
              Already built a game with HTML, CSS and JavaScript? Upload a ZIP of your project, configure the app name,
              package and icon, and MeowPack turns it into an installable Android APK.
            </p>
            <ol className="as-workflow">
              <li>
                <span className="as-workflow__icon"><WorkflowIcon kind="upload" size={22} /></span>
                <strong>Upload ZIP</strong>
                <em>HTML, CSS and JavaScript files</em>
              </li>
              <li>
                <span className="as-workflow__icon"><WorkflowIcon kind="sliders" size={22} /></span>
                <strong>Configure App</strong>
                <em>Name, package, icon and display options</em>
              </li>
              <li>
                <span className="as-workflow__icon"><WorkflowIcon kind="hammer" size={22} /></span>
                <strong>Build APK</strong>
                <em>Isolated Android build worker</em>
              </li>
              <li>
                <span className="as-workflow__icon"><WorkflowIcon kind="download" size={22} /></span>
                <strong>Download</strong>
                <em>Signed APK when the build completes</em>
              </li>
            </ol>
            <div className="as-actions-row">
              <Link to="/portal/web-to-apk" className="as-btn as-btn--primary">
                Try ZIP to APK Builder
                <ArrowRightIcon size={16} />
              </Link>
            </div>
            <p className="as-note">
              Builds run in an isolated Android worker, so completion time depends on the project and Gradle build.
            </p>
          </SiteReveal>
          <SiteReveal className="as-split__visual" delay={60}>
            <BuilderPreview />
          </SiteReveal>
        </div>
      </section>

      {/* Developers ------------------------------------------------------- */}
      <section className="as-section as-section--ice" id="developers" aria-labelledby="developers-title">
        <div className="as-shell">
          <SiteReveal>
            <div className="as-intro as-intro--center">
              <p className="as-eyebrow">Developers</p>
              <h2 id="developers-title" className="as-headline">
                Made for the people who make apps.
              </h2>
              <p className="as-intro__lede">
                One MeowPack account works in the app and on the web. Build a public developer profile, publish verified
                releases and talk directly to the people using your work.
              </p>
            </div>
          </SiteReveal>
          <div className="as-developer-grid">
            {[
              {
                title: 'One account',
                text: 'Use the same MeowPack account you already have in the Android app, or create one on the web.',
              },
              {
                title: 'Public developer profile',
                text: 'Share your studio details and GitHub handle. Your email address stays private.',
              },
              {
                title: 'Reviews and releases',
                text: 'Reply to reviews, manage listings and keep every version tied to its GitHub release.',
              },
            ].map((item, index) => (
              <SiteReveal key={item.title} delay={index * 60}>
                <h3 className="as-dev-feature__title">{item.title}</h3>
                <p className="as-dev-feature__text">{item.text}</p>
              </SiteReveal>
            ))}
          </div>
          <div className="as-actions-row as-actions-row--center">
            <Link to="/portal" className="as-btn as-btn--primary">
              Open Developer Studio
            </Link>
            <Link to="/portal/signin" className="as-link">
              Developer Sign In
              <ChevronRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      {/* Download band ---------------------------------------------------- */}
      <section className="as-download-band" aria-labelledby="download-title">
        <div className="as-shell as-download-band__inner">
          <div className="as-download-band__brand">
            <Mark className="as-download-band__mark" />
            <div>
              <h2 id="download-title">Take MeowPack with you.</h2>
              <p>
                Version {release.version} · {formatFileSize(release.size)} · Android 8.0 and newer. Releases are served
                directly from GitHub.
              </p>
            </div>
          </div>
          <div className="as-download-band__actions">
            <a className="as-btn as-btn--primary as-btn--large" href={release.apkUrl} download={release.apkName}>
              <DownloadIcon size={18} />
              Download MeowPack
            </a>
            <a className="as-link" href={release.htmlUrl} target="_blank" rel="noreferrer">
              Release notes
              <ChevronRight size={15} />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
