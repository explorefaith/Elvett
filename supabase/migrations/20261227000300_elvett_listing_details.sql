-- Listing details for the app: tag names, a single-listing lookup, distinct
-- discovery orderings and search over tags and features.
--
-- Forward-only companion to 20261226001000 and 20261226002000. The payload
-- keeps its existing keys; `tags` stays a list of slugs and `tag_names` adds
-- the display labels beside it.

begin;

create or replace function public.application_payload(app public.applications)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(app) || jsonb_build_object(
    'developer', case when d.id is null then null else to_jsonb(d) end,
    'category', case when c.id is null then null else to_jsonb(c) end,
    'tags', coalesce(
      (
        select jsonb_agg(t.slug order by t.slug)
        from public.application_tags at
        join public.tags t on t.id = at.tag_id
        where at.application_id = (app).id
      ),
      '[]'::jsonb
    ),
    'tag_names', coalesce(
      (
        select jsonb_agg(t.name order by t.slug)
        from public.application_tags at
        join public.tags t on t.id = at.tag_id
        where at.application_id = (app).id
      ),
      '[]'::jsonb
    ),
    'favourite_count', (
      select count(*) from public.wishlists w where w.application_id = (app).id
    ) + coalesce((app).demo_favourites, 0)
  )
  from (select 1) as anchor
  left join public.developers d on d.id = (app).developer_id
  left join public.categories c on c.id = (app).category_id;
$$;

-- One published listing, by id or slug, shaped exactly like the discovery feeds.
create or replace function public.get_application(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.application_payload(a)
  from public.applications a
  where a.status = 'published'
    and (a.id::text = coalesce(nullif(trim(p_id), ''), '')
         or a.slug = coalesce(nullif(trim(p_id), ''), ''))
  limit 1;
$$;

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
      (a.rating_count + coalesce(a.demo_rating_count, 0)) as total_rating_count,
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
    when 'top_rated' then r.total_rating_count > 0
    when 'trending' then r.total_rating_count > 0
    when 'popular' then r.total_rating_count > 0
    else true
  end
  order by
    case when p_section = 'featured' then r.published_key end desc nulls last,
    case when p_section = 'editors_pick' then r.total_rating end desc nulls last,
    case when p_section in ('new', 'recently_published') then r.published_key end desc nulls last,
    case when p_section = 'recently_updated' then r.updated_key end desc nulls last,
    -- "Most downloaded" is purely volume; "Popular" is how many people rated it.
    case when p_section = 'most_downloaded' then r.total_downloads end desc nulls last,
    case when p_section = 'popular' then r.total_rating_count end desc nulls last,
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

-- Search also finds an app by its tags and its feature bullets.
create or replace function public.search_applications(
  p_query text default '',
  p_type text default null,
  p_category text default null,
  p_min_rating double precision default null,
  p_min_downloads bigint default null,
  p_updated_after timestamptz default null,
  p_published_after timestamptz default null,
  p_free_only boolean default null,
  p_min_sdk integer default null,
  p_architecture text default null,
  p_limit integer default 24,
  p_offset integer default 0
)
returns setof jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with q as (
    select lower(trim(coalesce(p_query, ''))) as term
  ),
  scored as (
    select
      a.id,
      case
        when (a.rating_count + coalesce(a.demo_rating_count, 0)) > 0 then
          (a.rating_avg * a.rating_count + coalesce(a.demo_rating, 0) * coalesce(a.demo_rating_count, 0))
          / (a.rating_count + coalesce(a.demo_rating_count, 0))
        else 0
      end as total_rating,
      (a.download_count + coalesce(a.demo_downloads, 0)) as total_downloads
    from public.applications a
  )
  select public.application_payload(app)
  from scored s
  join public.applications app on app.id = s.id
  join public.categories c on c.id = app.category_id
  join public.developers d on d.id = app.developer_id
  cross join q
  where app.status = 'published'
    and (p_type is null or p_type = '' or app.app_type = p_type)
    and (p_category is null or p_category = '' or c.slug = p_category)
    and (p_min_rating is null or s.total_rating >= p_min_rating)
    and (p_min_downloads is null or s.total_downloads >= p_min_downloads)
    and (p_updated_after is null or coalesce(app.last_updated_at, app.updated_at) >= p_updated_after)
    and (p_published_after is null or coalesce(app.published_at, app.created_at) >= p_published_after)
    and (p_free_only is null or not p_free_only or app.is_free)
    and (p_min_sdk is null or app.min_sdk <= p_min_sdk)
    and (
      p_architecture is null
      or p_architecture = ''
      or cardinality(app.supported_architectures) = 0
      or p_architecture = any(app.supported_architectures)
    )
    and (
      q.term = ''
      or position(q.term in lower(app.name)) > 0
      or position(q.term in lower(app.short_description)) > 0
      or position(q.term in lower(app.description)) > 0
      or position(q.term in lower(d.name)) > 0
      or position(q.term in lower(coalesce(d.github_username, ''))) > 0
      or position(q.term in lower(c.name)) > 0
      or position(q.term in lower(app.package_name)) > 0
      or exists (
        select 1
        from public.application_tags at
        join public.tags t on t.id = at.tag_id
        where at.application_id = app.id
          and (position(q.term in lower(t.name)) > 0 or position(q.term in lower(t.slug)) > 0)
      )
      or exists (
        select 1 from unnest(app.features) as feature
        where position(q.term in lower(feature)) > 0
      )
    )
  order by
    case
      when q.term <> '' and lower(app.name) = q.term then 0
      when q.term <> '' and position(q.term in lower(app.name)) = 1 then 1
      when q.term <> '' and position(q.term in lower(app.name)) > 0 then 2
      else 3
    end,
    s.total_rating desc,
    s.total_downloads desc,
    coalesce(app.published_at, app.created_at) desc,
    app.name asc
  limit least(greatest(coalesce(p_limit, 24), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.application_payload(public.applications) from public;
grant execute on function public.application_payload(public.applications) to anon, authenticated, service_role;

revoke all on function public.get_application(text) from public;
grant execute on function public.get_application(text) to anon, authenticated, service_role;

revoke all on function public.discover_applications(text, text, text, integer, integer) from public;
grant execute on function public.discover_applications(text, text, text, integer, integer) to anon, authenticated, service_role;

revoke all on function public.search_applications(text, text, text, double precision, bigint, timestamptz, timestamptz, boolean, integer, text, integer, integer) from public;
grant execute on function public.search_applications(text, text, text, double precision, bigint, timestamptz, timestamptz, boolean, integer, text, integer, integer) to anon, authenticated, service_role;

commit;
