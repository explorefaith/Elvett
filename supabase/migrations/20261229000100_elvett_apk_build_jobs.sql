-- Web-to-APK Studio: build jobs, worker queue and private artifact buckets.
-- Applies on top of the existing marketplace migrations. Jobs are created and
-- updated by the studio API / build worker using the service role; developers
-- can read only their own jobs.

create table if not exists public.apk_build_jobs (
  id uuid primary key,
  developer_id uuid not null references public.developers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  project_name text not null default 'web-project',
  project_filename text,
  entry_path text,
  upload_path text not null,
  project_size bigint not null default 0,
  icon_path text,
  splash_path text,
  config jsonb not null default '{}'::jsonb,
  analysis jsonb,
  status text not null default 'uploading'
    check (status in ('uploading', 'queued', 'running', 'succeeded', 'failed', 'cancelled')),
  stage text not null default 'uploading',
  progress integer not null default 0 check (progress between 0 and 100),
  logs jsonb not null default '[]'::jsonb,
  error_message text,
  result jsonb,
  artifact_path text,
  artifact_size bigint,
  artifact_sha256 text,
  apk_package text,
  apk_version_name text,
  apk_version_code bigint,
  apk_min_sdk integer,
  apk_target_sdk integer,
  apk_permissions text[] not null default '{}',
  duration_ms bigint,
  worker_id text,
  attempts integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  started_at timestamptz,
  completed_at timestamptz,
  constraint apk_build_jobs_project_name_len check (char_length(project_name) between 1 and 120),
  constraint apk_build_jobs_stage_len check (char_length(stage) between 1 and 40),
  constraint apk_build_jobs_sha256_format check (artifact_sha256 is null or artifact_sha256 ~ '^[a-fA-F0-9]{64}$'),
  constraint apk_build_jobs_attempts_non_negative check (attempts >= 0)
);

create index if not exists apk_build_jobs_developer_idx
  on public.apk_build_jobs (developer_id, created_at desc);
create index if not exists apk_build_jobs_user_idx
  on public.apk_build_jobs (user_id, created_at desc);
create index if not exists apk_build_jobs_queue_idx
  on public.apk_build_jobs (status, created_at asc)
  where status = 'queued';

drop trigger if exists apk_build_jobs_set_updated_at on public.apk_build_jobs;
create trigger apk_build_jobs_set_updated_at
before update on public.apk_build_jobs
for each row execute function public.set_updated_at();

alter table public.apk_build_jobs enable row level security;

drop policy if exists "Developers read their own APK build jobs" on public.apk_build_jobs;
create policy "Developers read their own APK build jobs"
  on public.apk_build_jobs for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.apk_build_jobs from anon, authenticated;
grant select on table public.apk_build_jobs to authenticated;
grant all on table public.apk_build_jobs to service_role;

-- Atomically claim the oldest queued build job for one worker. The worker uses
-- the service role, so this function is not executable by browser clients.
create or replace function public.claim_apk_build_job(p_worker_id text)
returns setof public.apk_build_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed public.apk_build_jobs;
  claim_time timestamptz := timezone('utc', now());
begin
  select *
    into claimed
  from public.apk_build_jobs
  where status = 'queued'
  order by created_at asc
  limit 1
  for update skip locked;

  if not found then
    return;
  end if;

  update public.apk_build_jobs
     set status = 'running',
         stage = 'extracting',
         progress = 8,
         worker_id = p_worker_id,
         attempts = attempts + 1,
         started_at = claim_time,
         completed_at = null,
         error_message = null,
         logs = coalesce(logs, '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object(
             'at', to_char(claim_time, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
             'level', 'info',
             'message', 'Build worker picked up the job.'
           )
         )
   where id = claimed.id
  returning * into claimed;

  return next claimed;
end;
$$;

revoke all on function public.claim_apk_build_job(text) from public, anon, authenticated;
grant execute on function public.claim_apk_build_job(text) to service_role;

-- Recover jobs left running by a worker that crashed or lost its host.
create or replace function public.recover_stale_apk_build_jobs(p_timeout_minutes integer default 20)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  recovered integer;
begin
  update public.apk_build_jobs
     set status = 'failed',
         stage = 'failed',
         progress = least(progress, 99),
         error_message = 'The build worker stopped before finishing this build. Rebuild to try again.',
         completed_at = timezone('utc', now()),
         logs = coalesce(logs, '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object(
             'at', to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
             'level', 'error',
             'message', 'Recovered a stale build job after the worker timeout.'
           )
         )
   where status = 'running'
     and coalesce(started_at, updated_at) < timezone('utc', now()) - make_interval(mins => greatest(1, p_timeout_minutes));
  get diagnostics recovered = row_count;
  return recovered;
end;
$$;

revoke all on function public.recover_stale_apk_build_jobs(integer) from public, anon, authenticated;
grant execute on function public.recover_stale_apk_build_jobs(integer) to service_role;

-- Private buckets: uploads are written through short-lived signed upload URLs,
-- artifacts through the service role only. Published APKs are copied to the
-- public app-releases bucket by the publishing pipeline.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('apk-build-uploads', 'apk-build-uploads', false, 62914560,
        array['application/zip', 'application/x-zip-compressed', 'image/png', 'image/jpeg', 'image/webp']),
      ('apk-build-artifacts', 'apk-build-artifacts', false, 104857600,
        array['application/vnd.android.package-archive', 'image/png']),
      ('app-releases', 'app-releases', true, 104857600,
        array['application/vnd.android.package-archive'])
    on conflict (id) do nothing;
  end if;
end;
$$;

comment on table public.apk_build_jobs is 'Web-to-APK Studio builds: uploaded project, config, stage progress, logs and signed artifact metadata.';
