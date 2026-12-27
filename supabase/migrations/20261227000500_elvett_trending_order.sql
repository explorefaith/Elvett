-- Trending, made distinct: listings updated in the last six months that
-- already carry a solid number of ratings, newest first.
--
-- Supersedes the ordering introduced in 20261227000400.

begin;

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
    -- Trending: updated recently, already rated by a good number of people,
    -- newest first. Nothing else in this list is ordered by date.
    case when p_section = 'trending' then
      case when r.updated_key > now() - interval '180 days' then 2
           when r.updated_key > now() - interval '365 days' then 1
           else 0 end
    end desc nulls last,
    case when p_section = 'trending' then (r.total_rating_count >= 80)::integer end desc,
    case when p_section = 'trending' then r.updated_key end desc nulls last,
    case when p_section = 'trending' then r.total_downloads end desc nulls last,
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
