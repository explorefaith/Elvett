-- MeowPack automated APK security verification and publishing pipeline.
-- Additive, idempotent migration: existing listings, accounts, publishing jobs
-- and storage buckets are preserved. All pipeline tables are service-role only;
-- developers see outcomes through existing APIs and tokenised report pages.

begin;

create extension if not exists pgcrypto;

-- Policy ----------------------------------------------------------------------
-- Administrators can adjust thresholds and required checks without a deploy.
create table if not exists public.security_policy_config (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  version integer not null default 1,
  policy jsonb not null,
  active boolean not null default true,
  updated_by text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint security_policy_config_version_positive check (version >= 1)
);

drop trigger if exists security_policy_config_set_updated_at on public.security_policy_config;
create trigger security_policy_config_set_updated_at
before update on public.security_policy_config
for each row execute function public.set_updated_at();

insert into public.security_policy_config (name, version, policy)
values (
  'default',
  1,
  jsonb_build_object(
    'version', 1,
    'max_apk_size_mb', 80,
    'risk_score', jsonb_build_object(
      'approved_max', 24,
      'reject_min', 60,
      'weights', jsonb_build_object(
        'critical', 40,
        'high', 20,
        'medium', 8,
        'low', 2,
        'info', 0
      ),
      'confidence_multipliers', jsonb_build_object(
        'high', 1.0,
        'medium', 0.7,
        'low', 0.4
      )
    ),
    'decision', jsonb_build_object(
      'reject_on_critical', true,
      'reject_score_at_or_above', 60,
      'manual_review_on_high', true,
      'require_dynamic_analysis', true,
      'require_signature', true,
      'require_static_complete', true,
      'allow_failed_scan_publication', false
    ),
    'blocked_domains', '[]'::jsonb,
    'report', jsonb_build_object(
      'token_ttl_hours', 168,
      'rate_limit_per_hour', 60
    )
  )
)
on conflict (name) do nothing;

-- Submissions -----------------------------------------------------------------
create table if not exists public.verification_submissions (
  id uuid primary key default gen_random_uuid(),
  submission_ref text not null unique,
  application_id uuid references public.applications (id) on delete set null,
  developer_id uuid not null references public.developers (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  developer_email text,
  kind text not null check (kind in ('new_listing', 'new_release', 'build')),
  github_release_url text,
  github_repo_full_name text,
  github_tag text,
  github_release_id bigint,
  apk_asset_name text,
  apk_asset_url text,
  apk_sha256 text,
  apk_size bigint,
  package_name text,
  version_name text,
  version_code bigint,
  status text not null default 'pending'
    check (status in (
      'pending', 'under_review', 'scan_complete', 'manual_review',
      'approved', 'rejected', 'failed', 'cancelled'
    )),
  decision text check (decision is null or decision in ('approved', 'rejected', 'manual_review')),
  decision_reason text,
  risk_score integer check (risk_score is null or risk_score between 0 and 100),
  policy_version integer,
  metadata jsonb not null default '{}'::jsonb,
  pending_release jsonb not null default '{}'::jsonb,
  idempotency_key text unique,
  correlation_id text,
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  constraint verification_submissions_sha256_format
    check (apk_sha256 is null or apk_sha256 ~ '^[a-fA-F0-9]{64}$'),
  constraint verification_submissions_size_positive
    check (apk_size is null or apk_size > 0)
);

create index if not exists verification_submissions_developer_idx
  on public.verification_submissions (developer_id, created_at desc);
create index if not exists verification_submissions_application_idx
  on public.verification_submissions (application_id, created_at desc);
create index if not exists verification_submissions_status_idx
  on public.verification_submissions (status, created_at desc);
create index if not exists verification_submissions_sha256_idx
  on public.verification_submissions (apk_sha256)
  where apk_sha256 is not null;

drop trigger if exists verification_submissions_set_updated_at on public.verification_submissions;
create trigger verification_submissions_set_updated_at
before update on public.verification_submissions
for each row execute function public.set_updated_at();

-- Jobs ------------------------------------------------------------------------
create table if not exists public.verification_jobs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.verification_submissions (id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'scanned', 'finalizing', 'completed', 'failed', 'cancelled', 'dead_letter')),
  priority integer not null default 0,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  worker_id text,
  lease_expires_at timestamptz,
  available_at timestamptz not null default timezone('utc', now()),
  last_error text,
  result jsonb not null default '{}'::jsonb,
  correlation_id text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  started_at timestamptz,
  completed_at timestamptz,
  constraint verification_jobs_attempts_non_negative check (attempts >= 0),
  constraint verification_jobs_max_attempts_positive check (max_attempts >= 1)
);

create index if not exists verification_jobs_queue_idx
  on public.verification_jobs (status, priority desc, available_at asc)
  where status = 'queued';
create index if not exists verification_jobs_submission_idx
  on public.verification_jobs (submission_id, created_at desc);
create index if not exists verification_jobs_stale_idx
  on public.verification_jobs (status, lease_expires_at)
  where status = 'running';

drop trigger if exists verification_jobs_set_updated_at on public.verification_jobs;
create trigger verification_jobs_set_updated_at
before update on public.verification_jobs
for each row execute function public.set_updated_at();

-- Scans -----------------------------------------------------------------------
create table if not exists public.security_scans (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references public.verification_submissions (id) on delete cascade,
  application_id uuid references public.applications (id) on delete set null,
  scan_ref text not null unique,
  apk_sha256 text not null,
  scanner_version text not null default '1.0.0',
  status text not null default 'running'
    check (status in ('running', 'completed', 'partial', 'inconclusive', 'failed')),
  static_status text not null default 'pending'
    check (static_status in ('pending', 'completed', 'partial', 'failed')),
  dynamic_status text not null default 'pending'
    check (dynamic_status in ('pending', 'completed', 'inconclusive', 'failed', 'skipped')),
  risk_score integer check (risk_score is null or risk_score between 0 and 100),
  decision text check (decision is null or decision in ('approved', 'rejected', 'manual_review')),
  policy_version integer,
  apk_info jsonb not null default '{}'::jsonb,
  manifest_analysis jsonb not null default '{}'::jsonb,
  permission_analysis jsonb not null default '[]'::jsonb,
  api_analysis jsonb not null default '{}'::jsonb,
  trackers jsonb not null default '[]'::jsonb,
  secrets jsonb not null default '[]'::jsonb,
  endpoints jsonb not null default '[]'::jsonb,
  dynamic_analysis jsonb not null default '{}'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint security_scans_sha256_format check (apk_sha256 ~ '^[a-fA-F0-9]{64}$'),
  constraint security_scans_risk_range check (risk_score is null or risk_score between 0 and 100)
);

create index if not exists security_scans_application_idx
  on public.security_scans (application_id, created_at desc);
create index if not exists security_scans_status_idx
  on public.security_scans (status, created_at desc);

drop trigger if exists security_scans_set_updated_at on public.security_scans;
create trigger security_scans_set_updated_at
before update on public.security_scans
for each row execute function public.set_updated_at();

-- Findings --------------------------------------------------------------------
create table if not exists public.security_findings (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.security_scans (id) on delete cascade,
  submission_id uuid not null references public.verification_submissions (id) on delete cascade,
  finding_ref text not null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low', 'info')),
  category text not null,
  title text not null,
  description text not null,
  evidence jsonb not null default '{}'::jsonb,
  confidence text not null check (confidence in ('high', 'medium', 'low')),
  component text,
  remediation text not null default '',
  detection_source text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  constraint security_findings_scan_ref_unique unique (scan_id, finding_ref)
);

create index if not exists security_findings_submission_idx
  on public.security_findings (submission_id, severity);
create index if not exists security_findings_scan_idx
  on public.security_findings (scan_id, severity);

-- Reports ---------------------------------------------------------------------
create table if not exists public.security_reports (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references public.verification_submissions (id) on delete cascade,
  scan_id uuid references public.security_scans (id) on delete set null,
  report_ref text not null unique,
  token_hash text unique,
  token_expires_at timestamptz,
  token_revoked_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'final')),
  decision text check (decision is null or decision in ('approved', 'rejected', 'manual_review')),
  risk_score integer check (risk_score is null or risk_score between 0 and 100),
  summary text not null default '',
  deterministic_report jsonb not null default '{}'::jsonb,
  ai_report jsonb,
  ai_report_status text,
  generated_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists security_reports_set_updated_at on public.security_reports;
create trigger security_reports_set_updated_at
before update on public.security_reports
for each row execute function public.set_updated_at();

-- Remediation guides ----------------------------------------------------------
create table if not exists public.remediation_guides (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.security_reports (id) on delete cascade,
  submission_id uuid not null references public.verification_submissions (id) on delete cascade,
  finding_id uuid references public.security_findings (id) on delete cascade,
  finding_ref text not null,
  title text not null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low', 'info')),
  what_detected text not null,
  why_it_matters text not null,
  affected_component text,
  evidence jsonb not null default '{}'::jsonb,
  why_problematic text not null,
  steps jsonb not null default '[]'::jsonb,
  code_examples jsonb not null default '[]'::jsonb,
  best_practices jsonb not null default '[]'::jsonb,
  rebuild_steps jsonb not null default '[]'::jsonb,
  republish_steps jsonb not null default '[]'::jsonb,
  resubmit_steps jsonb not null default '[]'::jsonb,
  language text not null default 'generic',
  source text not null default 'deterministic' check (source in ('deterministic', 'ai')),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists remediation_guides_submission_idx
  on public.remediation_guides (submission_id, severity);

-- Release artifacts -----------------------------------------------------------
create table if not exists public.app_release_artifacts (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.verification_submissions (id) on delete cascade,
  application_id uuid references public.applications (id) on delete set null,
  developer_id uuid not null references public.developers (id) on delete cascade,
  kind text not null check (kind in ('github_apk', 'web_build_apk')),
  source_url text,
  storage_bucket text not null default 'verification-artifacts',
  storage_path text not null,
  file_name text,
  size_bytes bigint,
  sha256 text not null,
  github_release_id bigint,
  github_asset_id bigint,
  github_asset_name text,
  github_asset_updated_at timestamptz,
  github_asset_digest text,
  download_headers jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null default timezone('utc', now()) + interval '30 days',
  deleted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  constraint app_release_artifacts_sha256_format check (sha256 ~ '^[a-fA-F0-9]{64}$'),
  constraint app_release_artifacts_submission_kind_unique unique (submission_id, kind)
);

create index if not exists app_release_artifacts_sha256_idx
  on public.app_release_artifacts (sha256);
create index if not exists app_release_artifacts_expiry_idx
  on public.app_release_artifacts (expires_at)
  where deleted_at is null;

-- Publishing decisions --------------------------------------------------------
create table if not exists public.publishing_decisions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.verification_submissions (id) on delete cascade,
  application_id uuid references public.applications (id) on delete set null,
  decision text not null check (decision in ('approved', 'rejected', 'manual_review')),
  risk_score integer check (risk_score is null or risk_score between 0 and 100),
  policy_version integer,
  policy_snapshot jsonb not null default '{}'::jsonb,
  reasons jsonb not null default '[]'::jsonb,
  blocking_finding_refs text[] not null default '{}',
  decided_by text not null default 'system',
  applied boolean not null default false,
  applied_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists publishing_decisions_submission_idx
  on public.publishing_decisions (submission_id, created_at desc);

-- Notifications ---------------------------------------------------------------
create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid references public.verification_submissions (id) on delete set null,
  application_id uuid references public.applications (id) on delete set null,
  developer_id uuid references public.developers (id) on delete set null,
  channel text not null default 'email',
  recipient text,
  template text not null,
  idempotency_key text not null unique,
  subject text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  provider text not null default 'resend',
  provider_message_id text,
  error text,
  attempts integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  sent_at timestamptz
);

create index if not exists notification_logs_submission_idx
  on public.notification_logs (submission_id, created_at desc);

-- AI usage and response cache -------------------------------------------------
create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid references public.verification_submissions (id) on delete set null,
  scan_id uuid references public.security_scans (id) on delete set null,
  provider text not null default 'openrouter',
  model text,
  request_hash text,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  latency_ms integer,
  status text not null check (status in ('success', 'cached', 'failed', 'skipped')),
  cache_hit boolean not null default false,
  error text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists ai_usage_logs_created_idx
  on public.ai_usage_logs (created_at desc);
create index if not exists ai_usage_logs_submission_idx
  on public.ai_usage_logs (submission_id, created_at desc);

create table if not exists public.ai_response_cache (
  input_hash text primary key,
  provider text not null default 'openrouter',
  model text not null,
  response jsonb not null,
  created_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null default timezone('utc', now()) + interval '14 days'
);

-- Report access rate limiting -------------------------------------------------
create table if not exists public.verification_rate_limits (
  bucket_key text primary key,
  window_start timestamptz not null default timezone('utc', now()),
  count integer not null default 0,
  updated_at timestamptz not null default timezone('utc', now())
);

-- The existing publishing job history gains a soft link to verification state.
alter table public.publishing_jobs
  add column if not exists submission_id uuid references public.verification_submissions (id) on delete set null;
create index if not exists publishing_jobs_submission_idx
  on public.publishing_jobs (submission_id);

-- Row level security ----------------------------------------------------------
alter table public.security_policy_config enable row level security;
alter table public.verification_submissions enable row level security;
alter table public.verification_jobs enable row level security;
alter table public.security_scans enable row level security;
alter table public.security_findings enable row level security;
alter table public.security_reports enable row level security;
alter table public.remediation_guides enable row level security;
alter table public.app_release_artifacts enable row level security;
alter table public.publishing_decisions enable row level security;
alter table public.notification_logs enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.ai_response_cache enable row level security;
alter table public.verification_rate_limits enable row level security;

revoke all on table public.security_policy_config from anon, authenticated;
revoke all on table public.verification_submissions from anon, authenticated;
revoke all on table public.verification_jobs from anon, authenticated;
revoke all on table public.security_scans from anon, authenticated;
revoke all on table public.security_findings from anon, authenticated;
revoke all on table public.security_reports from anon, authenticated;
revoke all on table public.remediation_guides from anon, authenticated;
revoke all on table public.app_release_artifacts from anon, authenticated;
revoke all on table public.publishing_decisions from anon, authenticated;
revoke all on table public.notification_logs from anon, authenticated;
revoke all on table public.ai_usage_logs from anon, authenticated;
revoke all on table public.ai_response_cache from anon, authenticated;
revoke all on table public.verification_rate_limits from anon, authenticated;

grant all on table public.security_policy_config to service_role;
grant all on table public.verification_submissions to service_role;
grant all on table public.verification_jobs to service_role;
grant all on table public.security_scans to service_role;
grant all on table public.security_findings to service_role;
grant all on table public.security_reports to service_role;
grant all on table public.remediation_guides to service_role;
grant all on table public.app_release_artifacts to service_role;
grant all on table public.publishing_decisions to service_role;
grant all on table public.notification_logs to service_role;
grant all on table public.ai_usage_logs to service_role;
grant all on table public.ai_response_cache to service_role;
grant all on table public.verification_rate_limits to service_role;

-- Queue RPCs ------------------------------------------------------------------
create or replace function public.claim_verification_job(
  p_worker_id text,
  p_lease_minutes integer default 45
)
returns setof public.verification_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed public.verification_jobs;
  claim_time timestamptz := timezone('utc', now());
begin
  select *
    into claimed
  from public.verification_jobs
  where status = 'queued'
    and available_at <= claim_time
  order by priority desc, created_at asc
  limit 1
  for update skip locked;

  if not found then
    return;
  end if;

  update public.verification_jobs
     set status = 'running',
         worker_id = p_worker_id,
         attempts = attempts + 1,
         started_at = coalesce(started_at, claim_time),
         completed_at = null,
         lease_expires_at = claim_time + make_interval(mins => greatest(1, p_lease_minutes)),
         last_error = null
   where id = claimed.id
  returning * into claimed;

  update public.verification_submissions
     set status = 'under_review'
   where id = claimed.submission_id
     and status in ('pending', 'under_review');

  return next claimed;
end;
$$;

revoke all on function public.claim_verification_job(text, integer) from public, anon, authenticated;
grant execute on function public.claim_verification_job(text, integer) to service_role;

create or replace function public.recover_stale_verification_jobs(p_timeout_minutes integer default 45)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  recovered integer := 0;
begin
  with stale as (
    select id, attempts, max_attempts, submission_id
    from public.verification_jobs
    where status = 'running'
      and coalesce(lease_expires_at, started_at, updated_at)
          < timezone('utc', now()) - make_interval(mins => greatest(1, p_timeout_minutes))
    for update skip locked
  ),
  requeued as (
    update public.verification_jobs j
       set status = case when s.attempts >= s.max_attempts then 'dead_letter' else 'queued' end,
           available_at = timezone('utc', now()) + make_interval(mins => least(60, (s.attempts + 1) * 5)),
           lease_expires_at = null,
           last_error = coalesce(j.last_error, 'Worker lease expired before the verification finished.'),
           completed_at = case when s.attempts >= s.max_attempts then timezone('utc', now()) else null end
      from stale s
     where j.id = s.id
    returning j.submission_id, j.status
  ),
  failed_submissions as (
    update public.verification_submissions sub
       set status = 'failed',
           decision_reason = 'The verification worker stopped before finishing. Please resubmit the release.',
           completed_at = timezone('utc', now())
      from requeued r
     where sub.id = r.submission_id
       and r.status = 'dead_letter'
  )
  select count(*) into recovered from requeued;

  update public.security_scans sc
     set status = 'failed',
         error_message = coalesce(sc.error_message, 'The verification worker stopped before finishing.'),
         completed_at = timezone('utc', now())
    from public.verification_jobs j
   where sc.submission_id = j.submission_id
     and j.status = 'dead_letter'
     and sc.status = 'running';

  return recovered;
end;
$$;

revoke all on function public.recover_stale_verification_jobs(integer) from public, anon, authenticated;
grant execute on function public.recover_stale_verification_jobs(integer) to service_role;

-- Atomic fixed-window rate limiter for tokenised report pages.
create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_row public.verification_rate_limits;
  window_start_time timestamptz := timezone('utc', now());
begin
  insert into public.verification_rate_limits (bucket_key, window_start, count, updated_at)
  values (p_key, window_start_time, 1, window_start_time)
  on conflict (bucket_key) do update
    set count = case
          when public.verification_rate_limits.window_start
               <= window_start_time - make_interval(secs => greatest(1, p_window_seconds))
          then 1
          else public.verification_rate_limits.count + 1
        end,
        window_start = case
          when public.verification_rate_limits.window_start
               <= window_start_time - make_interval(secs => greatest(1, p_window_seconds))
          then window_start_time
          else public.verification_rate_limits.window_start
        end,
        updated_at = window_start_time
  returning * into current_row;

  return current_row.count <= greatest(1, p_limit);
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

-- Private artifact storage. Published APKs are still copied to app-releases
-- only after a successful publishing decision.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'verification-artifacts',
      'verification-artifacts',
      false,
      104857600,
      array['application/vnd.android.package-archive']
    )
    on conflict (id) do nothing;
  end if;
end;
$$;

comment on table public.verification_submissions is
  'One row per developer submission entering the automated security verification pipeline.';
comment on table public.verification_jobs is
  'Durable Postgres-backed queue for the isolated Python security scanner and finalizer.';
comment on table public.security_scans is
  'Raw deterministic scanner output, kept separate from AI interpretations.';
comment on table public.security_reports is
  'Final tokenised security reports. Raw report tokens are never stored, only SHA-256 hashes.';
comment on table public.app_release_artifacts is
  'Private copies of submitted APKs bound to the reviewed SHA-256 for post-scan publication checks.';

commit;
