-- Listing provenance and richer discovery for the seeded marketplace.
--
-- `listing_meta` records where each fact in a listing came from (APK
-- inspection, the developer's store listing, README, demo seed) so nothing in
-- the catalogue has to be taken on trust. Discovery gains a recency-aware
-- trending score and a "recommended" order that leans on the categories a
-- signed-in user already engages with.

begin;

alter table public.applications
  add column if not exists listing_meta jsonb not null default '{}'::jsonb;

comment on column public.applications.listing_meta is
  'Provenance of a listing: where its package, checksum, description and demo data came from.';

create index if not exists applications_listing_source_idx
  on public.applications ((listing_meta->>'source'))
  where listing_meta ? 'source';

-- Categories the caller already engages with (wishlists and real downloads).
-- Security definer only to read past table grants; it is scoped to auth.uid().
create or replace function public.user_category_interest()
returns table (category_id bigint, weight integer)
language sql
stable
security definer
set search_path = public
as $$
  select a.category_id::bigint, count(*)::integer
  from (
    select application_id from public.wishlists where user_id = (select auth.uid())
    union all
    select application_id from public.download_events where user_id = (select auth.uid())
  ) touched
  join public.applications a on a.id = touched.application_id
  group by a.category_id;
$$;

revoke all on function public.user_category_interest() from public;
grant execute on function public.user_category_interest() to anon, authenticated, service_role;

-- Categories with the number of published apps in each, for "Browse by category".
create or replace function public.marketplace_categories(p_type text default null)
returns setof jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'slug', c.slug,
    'name', c.name,
    'app_type', c.app_type,
    'description', c.description,
    'icon', c.icon,
    'keywords', to_jsonb(c.keywords),
    'sort_order', c.sort_order,
    'app_count', (select count(*) from public.applications a where a.category_id = c.id and a.status = 'published')
  )
  from public.categories c
  where p_type is null or p_type = '' or c.app_type = p_type
  order by c.sort_order, c.name;
$$;

revoke all on function public.marketplace_categories(text) from public;
grant execute on function public.marketplace_categories(text) to anon, authenticated, service_role;

create or replace function public.discover_applications(
  p_type text default null,
  p_section text default 'recommended',
  p_category text default null,
  p_limit integer default 12,
  p_offset integer default 0
)
returns setof jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with interest as (
    select * from public.user_category_interest()
  ),
  ranked as (
    select
      a.id,
      a.is_featured,
      a.is_editor_pick,
      coalesce(a.published_at, a.created_at) as published_key,
      coalesce(a.last_updated_at, a.updated_at) as updated_key,
      (a.download_count + coalesce(a.demo_downloads, 0)) as total_downloads,
      case
        when (a.rating_count + coalesce(a.demo_rating_count, 0)) > 0 then
          (a.rating_avg * a.rating_count + coalesce(a.demo_rating, 0) * coalesce(a.demo_rating_count, 0))
          / (a.rating_count + coalesce(a.demo_rating_count, 0))
        else 0
      end as total_rating,
      -- Trending favours recent releases that people are picking up, not just all-time hits.
      (a.download_count + coalesce(a.demo_downloads, 0))
        + 3 * (a.rating_count + coalesce(a.demo_rating_count, 0))
        + case when coalesce(a.last_updated_at, a.updated_at) > now() - interval '120 days' then 250 else 0 end
        + case when coalesce(a.published_at, a.created_at) > now() - interval '120 days' then 120 else 0 end
      as trending_score,
      coalesce((select i.weight from interest i where i.category_id = a.category_id), 0) as affinity
    from public.applications a
    join public.categories c on c.id = a.category_id
    where a.status = 'published'
      and (p_type is null or p_type = '' or a.app_type = p_type)
      and (p_category is null or p_category = '' or c.slug = p_category)
  )
  select public.application_payload(a)
  from ranked r
  join public.applications a on a.id = r.id
  where case coalesce(nullif(p_section, ''), 'recommended')
    when 'featured' then r.is_featured
    when 'editors_pick' then r.is_editor_pick
    when 'top_rated' then r.total_rating > 0
    when 'trending' then r.total_rating > 0
    else true
  end
  order by
    case when p_section = 'featured' then r.published_key end desc nulls last,
    case when p_section = 'editors_pick' then r.total_rating end desc nulls last,
    case when p_section = 'new' then r.published_key end desc nulls last,
    case when p_section = 'recently_updated' then r.updated_key end desc nulls last,
    case when p_section = 'popular' then r.total_downloads end desc nulls last,
    case when p_section = 'trending' then r.trending_score end desc nulls last,
    case when p_section = 'top_rated' then r.total_rating end desc nulls last,
    case when p_section = 'recommended' then r.affinity end desc nulls last,
    case when p_section = 'recommended' then r.is_editor_pick end desc nulls last,
    case when p_section = 'recommended' then r.is_featured end desc nulls last,
    r.total_rating desc,
    r.total_downloads desc,
    r.published_key desc,
    a.name asc
  limit least(greatest(coalesce(p_limit, 12), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.discover_applications(text, text, text, integer, integer) from public;
grant execute on function public.discover_applications(text, text, text, integer, integer) to anon, authenticated, service_role;

commit;
