-- Elvett web accounts and developer conversion.
-- This migration is safe to run on a fresh Supabase project. It creates only the
-- account and developer profile layer used by the website and the Android profile.

create extension if not exists pgcrypto;

-- Shared updated_at trigger ---------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Profiles --------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text,
  display_name text not null default 'Elvett member',
  avatar_url text,
  bio text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint profiles_display_name_len check (char_length(display_name) between 1 and 60),
  constraint profiles_username_len check (username is null or username ~ '^[a-z0-9_.]{3,24}$'),
  constraint profiles_bio_len check (bio is null or char_length(bio) <= 240),
  constraint profiles_avatar_url_https check (avatar_url is null or avatar_url ~ '^https://')
);

create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username))
  where username is not null;

alter table public.profiles enable row level security;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Automatically create a profile for every new Supabase Auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  chosen_name text;
begin
  chosen_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Elvett member'
  );

  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(chosen_name, 60),
    case when new.raw_user_meta_data ->> 'avatar_url' ~ '^https://' then new.raw_user_meta_data ->> 'avatar_url' else null end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Developers ------------------------------------------------------------------
create table if not exists public.developers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null,
  slug text not null unique,
  avatar_url text,
  description text not null,
  website text,
  github_username text not null,
  github_profile_url text not null,
  verified boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint developers_name_len check (char_length(trim(name)) between 2 and 60),
  constraint developers_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 48),
  constraint developers_description_len check (char_length(trim(description)) between 20 and 1200),
  constraint developers_github_username_format check (github_username ~ '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$'),
  constraint developers_website_https check (website is null or website ~ '^https://'),
  constraint developers_avatar_https check (avatar_url is null or avatar_url ~ '^https://'),
  constraint developers_github_profile_https check (github_profile_url ~ '^https://github\.com/')
);

create unique index if not exists developers_github_username_lower_key
  on public.developers (lower(github_username));

alter table public.developers enable row level security;

drop trigger if exists developers_set_updated_at on public.developers;
create trigger developers_set_updated_at
before update on public.developers
for each row execute function public.set_updated_at();

-- Privileges: verified status is service-role only. Developers can never set it.
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.developers from anon, authenticated;

grant select on table public.profiles to anon, authenticated;
grant insert (id, username, display_name, avatar_url, bio) on table public.profiles to authenticated;
grant update (username, display_name, avatar_url, bio) on table public.profiles to authenticated;

grant select on table public.developers to anon, authenticated;
grant insert (user_id, name, slug, avatar_url, description, website, github_username, github_profile_url)
  on table public.developers to authenticated;
grant update (name, slug, avatar_url, description, website, github_username, github_profile_url)
  on table public.developers to authenticated;
grant delete on table public.developers to authenticated;

grant all on table public.profiles to service_role;
grant all on table public.developers to service_role;

-- RLS policies: profiles ------------------------------------------------------
drop policy if exists "Profiles are public" on public.profiles;
create policy "Profiles are public"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "Users insert their own profile" on public.profiles;
create policy "Users insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "Users update their own profile" on public.profiles;
create policy "Users update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- RLS policies: developers ----------------------------------------------------
drop policy if exists "Developers are public" on public.developers;
create policy "Developers are public"
  on public.developers for select
  to anon, authenticated
  using (true);

drop policy if exists "Users create one developer profile for themselves" on public.developers;
create policy "Users create one developer profile for themselves"
  on public.developers for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and verified = false
  );

drop policy if exists "Developers update their own profile" on public.developers;
create policy "Developers update their own profile"
  on public.developers for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and verified = false
  );

drop policy if exists "Developers delete their own profile" on public.developers;
create policy "Developers delete their own profile"
  on public.developers for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Table-level comments for maintainers.
comment on table public.profiles is 'Public member profile. One row per Supabase Auth user, created by trigger.';
comment on table public.developers is 'Public developer identity. Created by converting an existing Elvett account; verified is service-role only.';
