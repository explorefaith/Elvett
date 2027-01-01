-- MeowPack admin panel: user feedback, app reports, page-view tracking, the
-- admin audit log and the admin-only statistics / developer ranking RPCs.
-- Additive and idempotent: existing rows, policies and grants are preserved.
-- Only `record_app_view` is public; every other object here is service-role only.

begin;

create extension if not exists pgcrypto;

-- Developers: remember when the verified badge was granted ----------------------
alter table public.developers
  add column if not exists verified_at timestamptz;

-- A verified developer must still be able to edit the rest of their profile.
-- `verified` itself stays protected by the column grant (it is not granted to
-- authenticated), so relaxing this policy cannot let anyone self-verify.
drop policy if exists "Developers update their own profile" on public.developers;
create policy "Developers update their own profile"
  on public.developers for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Page views --------------------------------------------------------------------
alter table public.applications
  add column if not exists view_count bigint not null default 0;

create table if not exists public.app_view_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.applications (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists app_view_events_created_idx
  on public.app_view_events (created_at);
create index if not exists app_view_events_application_idx
  on public.app_view_events (application_id, created_at);
create index if not exists app_view_events_user_idx
  on public.app_view_events (user_id, created_at)
  where user_id is not null;

alter table public.app_view_events enable row level security;
revoke all on table public.app_view_events from anon, authenticated;
grant all on table public.app_view_events to service_role;

-- Keep updated_at stable when only counters/ratings/views change.
create or replace function public.touch_application_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if (to_jsonb(new) - 'updated_at' - 'rating_avg' - 'rating_count' - 'download_count' - 'view_count')
     = (to_jsonb(old) - 'updated_at' - 'rating_avg' - 'rating_count' - 'download_count' - 'view_count') then
    new.updated_at := old.updated_at;
  else
    new.updated_at := timezone('utc', now());
  end if;
  return new;
end;
$$;

create or replace function public.record_app_view(p_application_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if p_application_id is null
     or not exists (select 1 from public.applications a where a.id = p_application_id and a.status = 'published') then
    raise exception 'Application not found.' using errcode = 'P0002';
  end if;

  update public.applications
  set view_count = view_count + 1
  where id = p_application_id;

  insert into public.app_view_events (application_id, user_id)
  values (p_application_id, uid);
end;
$$;

revoke all on function public.record_app_view(uuid) from public;
grant execute on function public.record_app_view(uuid) to anon, authenticated, service_role;

-- User feedback -----------------------------------------------------------------
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text,
  category text not null default 'other'
    check (category in ('bug', 'idea', 'question', 'other')),
  body text not null check (char_length(body) between 3 and 4000),
  page text check (page is null or char_length(page) <= 200),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'dismissed')),
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint feedback_email_format check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create index if not exists feedback_status_idx on public.feedback (status, created_at desc);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

drop trigger if exists feedback_set_updated_at on public.feedback;
create trigger feedback_set_updated_at
before update on public.feedback
for each row execute function public.set_updated_at();

alter table public.feedback enable row level security;
revoke all on table public.feedback from anon, authenticated;
grant all on table public.feedback to service_role;

-- User app reports --------------------------------------------------------------
create table if not exists public.app_reports (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  reporter_user_id uuid references auth.users (id) on delete set null,
  reporter_email text,
  reason text not null check (reason in ('malware', 'broken', 'inappropriate', 'policy', 'other')),
  details text check (details is null or char_length(details) <= 2000),
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint app_reports_email_format check (reporter_email is null or reporter_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create unique index if not exists app_reports_one_per_user_idx
  on public.app_reports (reporter_user_id, application_id)
  where reporter_user_id is not null;
create index if not exists app_reports_status_idx
  on public.app_reports (status, created_at desc);
create index if not exists app_reports_application_idx
  on public.app_reports (application_id, created_at desc);

drop trigger if exists app_reports_set_updated_at on public.app_reports;
create trigger app_reports_set_updated_at
before update on public.app_reports
for each row execute function public.set_updated_at();

alter table public.app_reports enable row level security;
revoke all on table public.app_reports from anon, authenticated;
grant all on table public.app_reports to service_role;

-- Admin audit trail -------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_email text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  note text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists admin_audit_log_created_idx
  on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx
  on public.admin_audit_log (target_type, target_id);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from anon, authenticated;
grant all on table public.admin_audit_log to service_role;

-- Time-window indexes used by the statistics below ------------------------------
create index if not exists download_events_created_idx on public.download_events (created_at);
create index if not exists wishlists_created_idx on public.wishlists (created_at);
create index if not exists wishlists_application_created_idx on public.wishlists (application_id, created_at);
create index if not exists reviews_created_idx on public.reviews (created_at);
create index if not exists security_findings_created_idx on public.security_findings (created_at);
create index if not exists security_findings_severity_idx
  on public.security_findings (severity, resolved);
create index if not exists security_reports_created_idx on public.security_reports (created_at desc);
create index if not exists applications_created_idx on public.applications (created_at);
create index if not exists developers_created_idx on public.developers (created_at);

-- Overview counters + daily series ----------------------------------------------
create or replace function public.admin_overview(p_days integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  days int := greatest(1, least(90, coalesce(p_days, 14)));
  now_utc timestamptz := timezone('utc', now());
  since_day timestamptz := date_trunc('day', now_utc) - make_interval(days => days - 1);
  since_7 timestamptz := now_utc - interval '7 days';
  since_30 timestamptz := now_utc - interval '30 days';
  result jsonb;
begin
  select jsonb_build_object(
    'generated_at', now_utc,
    'days', days,
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'new_7d', (select count(*) from auth.users where created_at >= since_7),
      'new_30d', (select count(*) from auth.users where created_at >= since_30)
    ),
    'developers', jsonb_build_object(
      'total', (select count(*) from public.developers),
      'linked', (select count(*) from public.developers where user_id is not null),
      'verified', (select count(*) from public.developers where verified)
    ),
    'apps', jsonb_build_object(
      'total', (select count(*) from public.applications),
      'published', (select count(*) from public.applications where status = 'published'),
      'draft', (select count(*) from public.applications where status = 'draft'),
      'pending_review', (select count(*) from public.applications where status = 'pending_review'),
      'rejected', (select count(*) from public.applications where status = 'rejected'),
      'suspended', (select count(*) from public.applications where status = 'suspended'),
      'demo', (select count(*) from public.applications where is_demo_listing),
      'featured', (select count(*) from public.applications where is_featured),
      'editor_picks', (select count(*) from public.applications where is_editor_pick)
    ),
    'threats', jsonb_build_object(
      'total', (select count(*) from public.security_findings),
      'open', (select count(*) from public.security_findings where not resolved),
      'critical_open', (select count(*) from public.security_findings where severity = 'critical' and not resolved),
      'high_open', (select count(*) from public.security_findings where severity = 'high' and not resolved),
      'medium_open', (select count(*) from public.security_findings where severity = 'medium' and not resolved),
      'low_open', (select count(*) from public.security_findings where severity = 'low' and not resolved),
      'by_severity', (
        select coalesce(jsonb_object_agg(s.severity, s.n), '{}'::jsonb)
        from (
          select severity, count(*) as n
          from public.security_findings
          group by severity
        ) s
      ),
      'by_category', (
        select coalesce(jsonb_agg(jsonb_build_object('category', c.category, 'count', c.n) order by c.n desc), '[]'::jsonb)
        from (
          select category, count(*) as n
          from public.security_findings
          group by category
          order by count(*) desc
          limit 12
        ) c
      )
    ),
    'reports', jsonb_build_object(
      'total', (select count(*) from public.security_reports),
      'revoked', (select count(*) from public.security_reports where token_revoked_at is not null),
      'this_month', (select count(*) from public.security_reports where created_at >= date_trunc('month', now_utc))
    ),
    'queue', jsonb_build_object(
      'manual_review', (select count(*) from public.verification_submissions where status = 'manual_review'),
      'pending', (select count(*) from public.verification_submissions where status in ('pending', 'under_review')),
      'failed_jobs', (select count(*) from public.verification_jobs where status in ('failed', 'dead_letter')),
      'failed_builds_30d', (select count(*) from public.apk_build_jobs where status = 'failed' and created_at >= since_30)
    ),
    'feedback', jsonb_build_object(
      'total', (select count(*) from public.feedback),
      'open', (select count(*) from public.feedback where status in ('open', 'in_progress'))
    ),
    'app_reports', jsonb_build_object(
      'total', (select count(*) from public.app_reports),
      'open', (select count(*) from public.app_reports where status in ('open', 'reviewing'))
    ),
    'engagement', jsonb_build_object(
      'downloads_lifetime', (select coalesce(sum(download_count), 0) from public.applications where not is_demo_listing),
      'views_lifetime', (select coalesce(sum(view_count), 0) from public.applications where not is_demo_listing),
      'saves_lifetime', (select count(*) from public.wishlists),
      'reviews_lifetime', (select count(*) from public.reviews)
    ),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'day', to_char(d.day, 'YYYY-MM-DD'),
          'signups', (select count(*) from auth.users u where u.created_at >= d.day and u.created_at < d.day + interval '1 day'),
          'views', (select count(*) from public.app_view_events v where v.created_at >= d.day and v.created_at < d.day + interval '1 day'),
          'downloads', (select count(*) from public.download_events e where e.created_at >= d.day and e.created_at < d.day + interval '1 day'),
          'saves', (select count(*) from public.wishlists w where w.created_at >= d.day and w.created_at < d.day + interval '1 day'),
          'reviews', (select count(*) from public.reviews r where r.created_at >= d.day and r.created_at < d.day + interval '1 day')
        ) order by d.day), '[]'::jsonb)
      from generate_series(since_day, date_trunc('day', now_utc), interval '1 day') as d(day)
    ),
    'top_apps_7d', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'name', s.name, 'slug', s.slug,
          'views', s.views, 'downloads', s.downloads, 'score', s.score
        ) order by s.score desc), '[]'::jsonb)
      from (
        select t.*, t.views + 3 * t.downloads + 3 * t.saves + 5 * t.reviews as score
        from (
          select a.id, a.name, a.slug,
            (select count(*) from public.app_view_events v where v.application_id = a.id and v.created_at >= since_7) as views,
            (select count(*) from public.download_events e where e.application_id = a.id and e.created_at >= since_7) as downloads,
            (select count(*) from public.wishlists w where w.application_id = a.id and w.created_at >= since_7) as saves,
            (select count(*) from public.reviews r where r.application_id = a.id and r.created_at >= since_7) as reviews
          from public.applications a
          where a.status = 'published'
        ) t
        where t.views + t.downloads + t.saves + t.reviews > 0
        order by score desc
        limit 8
      ) s
    )
  ) into result;
  return result;
end;
$$;

-- Weekly / monthly attention report ----------------------------------------------
create or replace function public.admin_attention(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  range_from timestamptz := p_from;
  range_to timestamptz := p_to;
  result jsonb;
begin
  if range_from is null or range_to is null or range_from >= range_to then
    raise exception 'Invalid attention range.' using errcode = '22023';
  end if;
  if range_to - range_from > interval '366 days' then
    raise exception 'Attention range is too long.' using errcode = '22023';
  end if;

  with active_users as (
    select user_id from public.download_events
    where user_id is not null and created_at >= range_from and created_at < range_to
    union
    select user_id from public.reviews
    where created_at >= range_from and created_at < range_to
    union
    select user_id from public.wishlists
    where created_at >= range_from and created_at < range_to
    union
    select user_id from public.app_view_events
    where user_id is not null and created_at >= range_from and created_at < range_to
  ),
  app_stats as (
    select a.id, a.name, a.slug, a.icon_url, a.developer_id, a.category_id, a.status, a.is_demo_listing,
      (select count(*) from public.app_view_events v where v.application_id = a.id and v.created_at >= range_from and v.created_at < range_to) as views,
      (select count(*) from public.download_events e where e.application_id = a.id and e.created_at >= range_from and e.created_at < range_to) as downloads,
      (select count(*) from public.wishlists w where w.application_id = a.id and w.created_at >= range_from and w.created_at < range_to) as saves,
      (select count(*) from public.reviews r where r.application_id = a.id and r.created_at >= range_from and r.created_at < range_to) as reviews
    from public.applications a
  ),
  scored as (
    select *, views + 2 * saves + 3 * reviews + downloads as score from app_stats
  )
  select jsonb_build_object(
    'from', range_from,
    'to', range_to,
    'totals', jsonb_build_object(
      'views', (select count(*) from public.app_view_events where created_at >= range_from and created_at < range_to),
      'downloads', (select count(*) from public.download_events where created_at >= range_from and created_at < range_to),
      'saves', (select count(*) from public.wishlists where created_at >= range_from and created_at < range_to),
      'reviews', (select count(*) from public.reviews where created_at >= range_from and created_at < range_to),
      'signups', (select count(*) from auth.users where created_at >= range_from and created_at < range_to),
      'active_users', (select count(*) from active_users),
      'new_apps', (select count(*) from public.applications where published_at >= range_from and published_at < range_to and not is_demo_listing),
      'new_reports', (select count(*) from public.security_reports where created_at >= range_from and created_at < range_to),
      'new_app_reports', (select count(*) from public.app_reports where created_at >= range_from and created_at < range_to),
      'new_feedback', (select count(*) from public.feedback where created_at >= range_from and created_at < range_to)
    ),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'day', to_char(d.day, 'YYYY-MM-DD'),
          'views', (select count(*) from public.app_view_events v where v.created_at >= d.day and v.created_at < d.day + interval '1 day'),
          'downloads', (select count(*) from public.download_events e where e.created_at >= d.day and e.created_at < d.day + interval '1 day'),
          'saves', (select count(*) from public.wishlists w where w.created_at >= d.day and w.created_at < d.day + interval '1 day'),
          'reviews', (select count(*) from public.reviews r where r.created_at >= d.day and r.created_at < d.day + interval '1 day'),
          'signups', (select count(*) from auth.users u where u.created_at >= d.day and u.created_at < d.day + interval '1 day')
        ) order by d.day), '[]'::jsonb)
      from generate_series(date_trunc('day', range_from), date_trunc('day', range_to - interval '1 microsecond'), interval '1 day') as d(day)
    ),
    'top_apps', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'name', s.name, 'slug', s.slug, 'icon_url', s.icon_url,
          'views', s.views, 'downloads', s.downloads, 'saves', s.saves, 'reviews', s.reviews, 'score', s.score
        ) order by s.score desc), '[]'::jsonb)
      from (
        select * from scored
        where status = 'published' and score > 0
        order by score desc
        limit 8
      ) s
    ),
    'top_categories', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'name', c.name, 'slug', c.slug,
          'views', c.views, 'downloads', c.downloads, 'saves', c.saves, 'reviews', c.reviews, 'score', c.score
        ) order by c.score desc), '[]'::jsonb)
      from (
        select cat.name, cat.slug,
          sum(s.views)::bigint as views, sum(s.downloads)::bigint as downloads,
          sum(s.saves)::bigint as saves, sum(s.reviews)::bigint as reviews,
          sum(s.score)::bigint as score
        from scored s
        join public.categories cat on cat.id = s.category_id
        where s.status = 'published'
        group by cat.id
        having sum(s.score) > 0
        order by sum(s.score) desc
        limit 6
      ) c
    ),
    'top_developers', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', d.id, 'name', d.name, 'slug', d.slug, 'avatar_url', d.avatar_url, 'verified', d.verified,
          'views', d.views, 'downloads', d.downloads, 'saves', d.saves, 'reviews', d.reviews, 'score', d.score
        ) order by d.score desc), '[]'::jsonb)
      from (
        select dev.id, dev.name, dev.slug, dev.avatar_url, dev.verified,
          sum(s.views)::bigint as views, sum(s.downloads)::bigint as downloads,
          sum(s.saves)::bigint as saves, sum(s.reviews)::bigint as reviews,
          sum(s.score)::bigint as score
        from scored s
        join public.developers dev on dev.id = s.developer_id
        where s.status = 'published'
        group by dev.id
        having sum(s.score) > 0
        order by sum(s.score) desc
        limit 6
      ) d
    )
  ) into result;
  return result;
end;
$$;

-- Admin-only developer ranking + verified-badge eligibility ----------------------
create or replace function public.admin_developer_ranking(
  p_real_only boolean default true,
  p_limit integer default 50,
  p_offset integer default 0,
  p_min_apps integer default 2,
  p_min_engagement integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  lim int := greatest(1, least(200, coalesce(p_limit, 50)));
  off int := greatest(0, coalesce(p_offset, 0));
  real_only boolean := coalesce(p_real_only, true);
  min_apps int := greatest(0, coalesce(p_min_apps, 2));
  min_eng int := greatest(0, coalesce(p_min_engagement, 50));
  result jsonb;
begin
  with app_stats as (
    select a.id, a.developer_id, a.status, a.is_demo_listing, a.download_count, a.rating_avg, a.rating_count, a.updated_at,
      (select count(*) from public.wishlists w where w.application_id = a.id) as saves,
      (select count(*) from public.reviews r where r.application_id = a.id) as reviews
    from public.applications a
  ),
  per_dev as (
    select d.id, d.name, d.slug, d.avatar_url, d.verified, d.verified_at, d.created_at,
      count(*) filter (where s.status = 'published' and (not real_only or not s.is_demo_listing))::bigint as apps_published,
      coalesce(sum(s.download_count) filter (where s.status = 'published' and (not real_only or not s.is_demo_listing)), 0)::bigint as downloads,
      coalesce(sum(s.saves) filter (where s.status = 'published' and (not real_only or not s.is_demo_listing)), 0)::bigint as saves,
      coalesce(sum(s.reviews) filter (where s.status = 'published' and (not real_only or not s.is_demo_listing)), 0)::bigint as reviews,
      round(
        (
          coalesce(sum(s.rating_avg * s.rating_count) filter (where s.status = 'published' and s.rating_count > 0 and (not real_only or not s.is_demo_listing)), 0)
          / nullif(sum(s.rating_count) filter (where s.status = 'published' and s.rating_count > 0 and (not real_only or not s.is_demo_listing)), 0)
        )::numeric,
        2
      ) as rating,
      max(s.updated_at) filter (where not real_only or not s.is_demo_listing) as last_activity
    from public.developers d
    left join app_stats s on s.developer_id = d.id
    group by d.id
  ),
  scored as (
    select *,
      downloads + saves + reviews as engagement,
      apps_published * 40 + downloads + saves * 3 + reviews * 5 as score
    from per_dev
  ),
  ranked as (
    select *,
      row_number() over (order by score desc, apps_published desc, name asc) as rank_no,
      (apps_published >= min_apps and downloads + saves + reviews >= min_eng) as eligible
    from scored
  )
  select jsonb_build_object(
    'total', (select count(*) from ranked),
    'min_apps', min_apps,
    'min_engagement', min_eng,
    'real_only', real_only,
    'verified_count', (select count(*) from ranked where verified),
    'eligible_count', (select count(*) from ranked where eligible and not verified),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.rank_no)
      from (
        select rank_no, id, name, slug, avatar_url, verified, verified_at, created_at,
               apps_published, downloads, saves, reviews, rating, engagement, score, eligible, last_activity
        from ranked
        order by rank_no
        limit lim offset off
      ) r
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

-- Per-user activity counters for the user list ---------------------------------
create or replace function public.admin_user_activity()
returns table (
  user_id uuid,
  downloads bigint,
  reviews bigint,
  saves bigint,
  views bigint,
  last_active timestamptz
)
language sql
security definer
set search_path = public
as $$
  select u.user_id,
    count(*) filter (where u.kind = 'download')::bigint as downloads,
    count(*) filter (where u.kind = 'review')::bigint as reviews,
    count(*) filter (where u.kind = 'save')::bigint as saves,
    count(*) filter (where u.kind = 'view')::bigint as views,
    max(u.at) as last_active
  from (
    select user_id, 'download'::text as kind, created_at as at from public.download_events where user_id is not null
    union all
    select user_id, 'review'::text, created_at from public.reviews
    union all
    select user_id, 'save'::text, created_at from public.wishlists
    union all
    select user_id, 'view'::text, created_at from public.app_view_events where user_id is not null
  ) u
  group by u.user_id;
$$;

revoke all on function public.admin_overview(integer) from public, anon, authenticated;
revoke all on function public.admin_attention(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_developer_ranking(boolean, integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_user_activity() from public, anon, authenticated;
grant execute on function public.admin_overview(integer) to service_role;
grant execute on function public.admin_attention(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_developer_ranking(boolean, integer, integer, integer, integer) to service_role;
grant execute on function public.admin_user_activity() to service_role;

comment on table public.feedback is 'Messages from website visitors. Inserted through /api/public (rate-limited); read by admins only.';
comment on table public.app_reports is 'User reports against a listing. Inserted through /api/public (rate-limited); read by admins only.';
comment on table public.app_view_events is 'One row per app page view (anonymous views have user_id null).';
comment on table public.admin_audit_log is 'Every mutating administrator action, with the actor email and target.';
comment on function public.admin_overview(integer) is 'Admin-only dashboard counters and daily series. Service role only.';
comment on function public.admin_attention(timestamptz, timestamptz) is 'Admin-only attention report for a date range. Service role only.';
comment on function public.admin_developer_ranking(boolean, integer, integer, integer, integer) is 'Admin-only developer ranking by published apps and engagement. Service role only.';
comment on function public.admin_user_activity() is 'Admin-only per-user download, review, save and view counters. Service role only.';

commit;
