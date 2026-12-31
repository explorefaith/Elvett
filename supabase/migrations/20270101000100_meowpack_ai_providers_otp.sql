-- MeowPack follow-up: SMTP OTP flows, multi-provider OpenAI-compatible AI config
-- and storage-free GitHub verification artifacts.
-- Additive and idempotent; existing data is preserved.

begin;

create extension if not exists pgcrypto;

-- OTP records ----------------------------------------------------------------
create table if not exists public.email_otps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in (
    'signup', 'password_reset', 'login', 'email_change', 'sensitive_action', 'verify_email'
  )),
  code_hash text,
  provider_reference text,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  ip_hash text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint email_otps_email_format check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' and char_length(email) <= 320),
  constraint email_otps_attempts_non_negative check (attempts >= 0)
);

create index if not exists email_otps_lookup_idx
  on public.email_otps (lower(email), purpose, created_at desc);
create index if not exists email_otps_expiry_idx
  on public.email_otps (expires_at);

drop trigger if exists email_otps_set_updated_at on public.email_otps;
create trigger email_otps_set_updated_at
before update on public.email_otps
for each row execute function public.set_updated_at();

alter table public.email_otps enable row level security;
revoke all on table public.email_otps from anon, authenticated;
grant all on table public.email_otps to service_role;

-- Multiple OpenAI-compatible AI providers --------------------------------------
create table if not exists public.ai_provider_config (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  base_url text not null,
  model_id text not null,
  api_key_enc bytea,
  api_key_hint text,
  priority integer not null default 100,
  enabled boolean not null default true,
  extra_headers jsonb not null default '{}'::jsonb,
  timeout_seconds integer not null default 45,
  last_tested_at timestamptz,
  last_test_status text,
  last_test_error text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint ai_provider_config_name_len check (char_length(trim(name)) between 1 and 80),
  constraint ai_provider_config_url_https check (base_url ~ '^https://'),
  constraint ai_provider_config_model_len check (char_length(trim(model_id)) between 1 and 200),
  constraint ai_provider_config_priority_range check (priority between 0 and 9999),
  constraint ai_provider_config_timeout_range check (timeout_seconds between 5 and 180)
);

create index if not exists ai_provider_config_active_idx
  on public.ai_provider_config (enabled, priority asc, created_at asc);

drop trigger if exists ai_provider_config_set_updated_at on public.ai_provider_config;
create trigger ai_provider_config_set_updated_at
before update on public.ai_provider_config
for each row execute function public.set_updated_at();

alter table public.ai_provider_config enable row level security;
revoke all on table public.ai_provider_config from anon, authenticated;
grant all on table public.ai_provider_config to service_role;

-- Provider listing; returns decrypted key only to service_role callers that
-- explicitly request it (worker + admin test action). A secret mismatch is a
-- deployment error and is reported as such instead of a raw pgcrypto failure.
create or replace function public.decrypt_ai_provider_key(p_key bytea, p_secret text)
returns text
language plpgsql
immutable
set search_path = public, extensions
as $$
begin
  return pgp_sym_decrypt(p_key, p_secret);
exception when others then
  raise exception 'AI provider API key could not be decrypted: AI_PROVIDER_ENCRYPTION_KEY does not match the secret used when the provider was saved.';
end;
$$;

revoke all on function public.decrypt_ai_provider_key(bytea, text) from public, anon, authenticated;

create or replace function public.list_ai_providers(p_secret text, p_include_key boolean default false)
returns table (
  id uuid,
  name text,
  base_url text,
  model_id text,
  api_key text,
  api_key_hint text,
  priority integer,
  enabled boolean,
  extra_headers jsonb,
  timeout_seconds integer,
  last_tested_at timestamptz,
  last_test_status text,
  last_test_error text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    p.id,
    p.name,
    p.base_url,
    p.model_id,
    case
      when p_include_key and p.api_key_enc is not null and coalesce(p_secret, '') <> ''
        then public.decrypt_ai_provider_key(p.api_key_enc, p_secret)
      else null
    end as api_key,
    p.api_key_hint,
    p.priority,
    p.enabled,
    p.extra_headers,
    p.timeout_seconds,
    p.last_tested_at,
    p.last_test_status,
    p.last_test_error,
    p.created_at,
    p.updated_at
  from public.ai_provider_config p
  order by p.priority asc, p.created_at asc;
$$;

revoke all on function public.list_ai_providers(text, boolean) from public, anon, authenticated;
grant execute on function public.list_ai_providers(text, boolean) to service_role;

-- The return type may change between revisions; create or replace cannot.
drop function if exists public.save_ai_provider(text, text, text, text, text, uuid, integer, boolean, jsonb, integer);

create or replace function public.save_ai_provider(
  p_secret text,
  p_name text,
  p_base_url text,
  p_model_id text,
  p_api_key text default null,
  p_id uuid default null,
  p_priority integer default 100,
  p_enabled boolean default true,
  p_extra_headers jsonb default '{}'::jsonb,
  p_timeout_seconds integer default 45
)
returns table (
  id uuid,
  name text,
  base_url text,
  model_id text,
  api_key_hint text,
  priority integer,
  enabled boolean,
  extra_headers jsonb,
  timeout_seconds integer,
  last_tested_at timestamptz,
  last_test_status text,
  last_test_error text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_id uuid := p_id;
  clean_key text := nullif(trim(coalesce(p_api_key, '')), '');
  hint text;
begin
  if coalesce(trim(p_secret), '') = '' then
    raise exception 'Encryption secret is required.';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Provider name is required.';
  end if;
  if coalesce(trim(p_base_url), '') !~ '^https://' then
    raise exception 'Provider base URL must use https://.';
  end if;
  if coalesce(trim(p_model_id), '') = '' then
    raise exception 'Model id is required.';
  end if;

  if target_id is null then
    if clean_key is null then
      raise exception 'API key is required for a new provider.';
    end if;
    hint := right(clean_key, 4);
    insert into public.ai_provider_config
      (name, base_url, model_id, api_key_enc, api_key_hint, priority, enabled, extra_headers, timeout_seconds)
    values
      (trim(p_name), rtrim(trim(p_base_url), '/'), trim(p_model_id), pgp_sym_encrypt(clean_key, p_secret), hint, p_priority, p_enabled, coalesce(p_extra_headers, '{}'::jsonb), p_timeout_seconds)
    returning ai_provider_config.id into target_id;
  else
    -- Qualify the column: the output row also exposes "id", so a bare name is
    -- ambiguous between the table column and the function's output variable.
    if not exists (select 1 from public.ai_provider_config existing where existing.id = target_id) then
      raise exception 'AI provider was not found.';
    end if;
    if clean_key is not null then
      hint := right(clean_key, 4);
      update public.ai_provider_config p
         set name = trim(p_name),
             base_url = rtrim(trim(p_base_url), '/'),
             model_id = trim(p_model_id),
             api_key_enc = pgp_sym_encrypt(clean_key, p_secret),
             api_key_hint = hint,
             priority = p_priority,
             enabled = p_enabled,
             extra_headers = coalesce(p_extra_headers, '{}'::jsonb),
             timeout_seconds = p_timeout_seconds
       where p.id = target_id;
    else
      update public.ai_provider_config p
         set name = trim(p_name),
             base_url = rtrim(trim(p_base_url), '/'),
             model_id = trim(p_model_id),
             priority = p_priority,
             enabled = p_enabled,
             extra_headers = coalesce(p_extra_headers, '{}'::jsonb),
             timeout_seconds = p_timeout_seconds
       where p.id = target_id;
    end if;
  end if;

  return query
    select p.id, p.name, p.base_url, p.model_id, p.api_key_hint, p.priority, p.enabled,
           p.extra_headers, p.timeout_seconds, p.last_tested_at, p.last_test_status, p.last_test_error, p.created_at, p.updated_at
    from public.ai_provider_config p
    where p.id = target_id;
exception
  when unique_violation then
    raise exception 'An AI provider with that name already exists.';
end;
$$;

revoke all on function public.save_ai_provider(text, text, text, text, text, uuid, integer, boolean, jsonb, integer) from public, anon, authenticated;
grant execute on function public.save_ai_provider(text, text, text, text, text, uuid, integer, boolean, jsonb, integer) to service_role;

create or replace function public.delete_ai_provider(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.ai_provider_config where id = p_id;
  get diagnostics removed = row_count;
  return removed > 0;
end;
$$;

revoke all on function public.delete_ai_provider(uuid) from public, anon, authenticated;
grant execute on function public.delete_ai_provider(uuid) to service_role;

-- GitHub verification no longer stores a full APK copy in Supabase Storage;
-- the worker downloads directly from the verified GitHub asset URL. Studio
-- build artifacts reuse the existing private apk-build-artifacts object.
alter table public.app_release_artifacts
  alter column storage_path drop not null;

comment on table public.email_otps is 'Hashed OTP records for signup, password reset, login and sensitive action verification.';
comment on table public.ai_provider_config is 'Admin-managed OpenAI-compatible AI providers with pgcrypto-encrypted API keys.';

commit;
