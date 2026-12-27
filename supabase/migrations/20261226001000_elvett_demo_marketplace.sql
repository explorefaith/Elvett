-- Elvett demo marketplace listing enhancement
--
-- Adds the metadata and demo-data separation needed to publish the open-source
-- catalogue while keeping real user activity (downloads, wishlists, reviews)
-- separate from seeded demo statistics.

begin;

-- Imported GitHub developers do not have an Elvett Auth account.
alter table public.developers alter column user_id drop not null;

-- Listing metadata and clearly-labelled demo statistics.
alter table public.applications
  add column if not exists features text[] not null default '{}',
  add column if not exists demo_downloads integer not null default 0,
  add column if not exists demo_favourites integer not null default 0,
  add column if not exists demo_rating numeric(3,2) not null default 0,
  add column if not exists demo_rating_count integer not null default 0,
  add column if not exists is_demo_listing boolean not null default false;

-- Demo reviews are stored separately from real user reviews. Real reviews keep
-- their auth.users foreign key and verified-install semantics.
create table if not exists public.demo_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  reviewer_name text not null,
  avatar_url text,
  rating integer not null check (rating between 1 and 5),
  title text,
  body text not null,
  helpful_count integer not null default 0,
  is_demo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists demo_reviews_application_idx
  on public.demo_reviews (application_id, created_at desc);

alter table public.demo_reviews enable row level security;

drop policy if exists "Demo reviews are public" on public.demo_reviews;
create policy "Demo reviews are public"
  on public.demo_reviews for select
  to anon, authenticated
  using (true);

revoke all on table public.demo_reviews from anon, authenticated;
grant select on table public.demo_reviews to anon, authenticated;
grant all on table public.demo_reviews to service_role;

comment on table public.demo_reviews is 'Clearly-labelled sample reviews for the demo marketplace. Never treated as real user feedback.';

-- application_payload: include tags, favourites and the new demo fields.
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
    'favourite_count', (
      select count(*) from public.wishlists w where w.application_id = (app).id
    ) + coalesce((app).demo_favourites, 0)
  )
  from (select 1) as anchor
  left join public.developers d on d.id = (app).developer_id
  left join public.categories c on c.id = (app).category_id;
$$;

-- discover_applications: meaningful sections that combine real and demo activity.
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
  with ranked as (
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
      end as total_rating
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
    else true
  end
  order by
    case when p_section = 'featured' then r.is_featured end desc nulls last,
    case when p_section = 'featured' then r.published_key end desc nulls last,
    case when p_section = 'editors_pick' then r.is_editor_pick end desc nulls last,
    case when p_section = 'editors_pick' then r.total_rating end desc nulls last,
    case when p_section = 'new' then r.published_key end desc nulls last,
    case when p_section = 'recently_updated' then r.updated_key end desc nulls last,
    case when p_section = 'popular' then r.total_downloads end desc nulls last,
    case when p_section = 'trending' then r.total_rating end desc nulls last,
    case when p_section = 'trending' then r.total_downloads end desc nulls last,
    case when p_section = 'top_rated' then r.total_rating end desc nulls last,
    r.is_featured desc,
    r.is_editor_pick desc,
    r.total_rating desc,
    r.total_downloads desc,
    r.published_key desc,
    a.name asc
  limit least(greatest(coalesce(p_limit, 12), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- search_applications: rank by the same combined activity signal.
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
      or position(q.term in lower(c.name)) > 0
      or position(q.term in lower(app.package_name)) > 0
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

-- get_application_reviews: real reviews plus clearly-flagged demo reviews.
create or replace function public.get_application_reviews(
  p_application_id uuid default null,
  p_sort text default 'helpful',
  p_limit integer default 15,
  p_offset integer default 0
)
returns setof jsonb
language sql
stable
security definer
set search_path = public
as $$
  with combined as (
    select
      to_jsonb(r) || jsonb_build_object(
        'author', case when p.id is null then null else to_jsonb(p) end,
        'my_vote', case
          when v.review_id is null then null
          when v.helpful then 1
          else -1
        end,
        'is_demo', false
      ) as data,
      r.helpful_count as helpful_sort,
      r.rating as rating_sort,
      r.created_at as created_sort
    from public.reviews r
    left join public.profiles p on p.id = r.user_id
    left join public.review_votes v on v.review_id = r.id and v.user_id = (select auth.uid())
    where r.application_id = p_application_id

    union all

    select
      jsonb_build_object(
        'id', d.id,
        'application_id', d.application_id,
        'user_id', null,
        'rating', d.rating,
        'title', d.title,
        'body', d.body,
        'helpful_count', d.helpful_count,
        'not_helpful_count', 0,
        'verified_install', false,
        'developer_reply', null,
        'developer_reply_at', null,
        'created_at', d.created_at,
        'updated_at', d.created_at,
        'author', jsonb_build_object(
          'id', null,
          'display_name', d.reviewer_name,
          'avatar_url', d.avatar_url
        ),
        'my_vote', null,
        'is_demo', true
      ) as data,
      d.helpful_count as helpful_sort,
      d.rating as rating_sort,
      d.created_at as created_sort
    from public.demo_reviews d
    where d.application_id = p_application_id
  )
  select data
  from combined
  order by
    case when coalesce(p_sort, 'helpful') = 'helpful' then helpful_sort end desc nulls last,
    case when coalesce(p_sort, 'helpful') = 'highest' then rating_sort end desc nulls last,
    case when coalesce(p_sort, 'helpful') = 'lowest' then rating_sort end asc nulls last,
    case when coalesce(p_sort, 'helpful') = 'newest' then created_sort end desc nulls last,
    created_sort desc
  limit least(greatest(coalesce(p_limit, 15), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Keep execute grants explicit after replacing the functions.
revoke all on function public.application_payload(public.applications) from public;
grant execute on function public.application_payload(public.applications) to anon, authenticated, service_role;

revoke all on function public.discover_applications(text, text, text, integer, integer) from public;
grant execute on function public.discover_applications(text, text, text, integer, integer) to anon, authenticated, service_role;

revoke all on function public.search_applications(text, text, text, double precision, bigint, timestamptz, timestamptz, boolean, integer, text, integer, integer) from public;
grant execute on function public.search_applications(text, text, text, double precision, bigint, timestamptz, timestamptz, boolean, integer, text, integer, integer) to anon, authenticated, service_role;

revoke all on function public.get_application_reviews(uuid, text, integer, integer) from public;
grant execute on function public.get_application_reviews(uuid, text, integer, integer) to anon, authenticated, service_role;

commit;
