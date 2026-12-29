import { supabase } from './supabase';

export type PortalDeveloper = {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
  description: string;
  website: string | null;
  github_username: string;
  github_profile_url: string;
  verified: boolean;
  created_at: string;
  updated_at?: string;
};

export type PortalCategory = {
  id: number;
  slug: string;
  name: string;
  app_type: 'app' | 'game';
  description?: string | null;
  sort_order?: number;
};

export type PortalVersion = {
  id: string;
  application_id: string;
  version_name: string;
  version_code: number;
  release_notes: string | null;
  release_date: string | null;
  min_sdk: number;
  target_sdk: number | null;
  architectures: string[];
  permissions: string[];
  download_size: number;
  sha256: string;
  github_release_url: string | null;
  github_tag: string | null;
  apk_asset_name: string | null;
  apk_download_url: string | null;
  is_current: boolean;
  created_at: string;
};

export type PortalScreenshot = {
  id: string;
  application_id: string;
  url: string;
  sort_order: number;
  alt_text: string | null;
};

export type PortalApplication = {
  id: string;
  developer_id: string;
  category_id: number;
  name: string;
  slug: string;
  package_name: string;
  short_description: string;
  description: string;
  featured_description: string | null;
  app_type: 'app' | 'game';
  icon_url: string | null;
  feature_graphic_url: string | null;
  privacy_policy_url: string | null;
  website_url: string | null;
  status: string;
  version_name: string;
  version_code: number;
  min_sdk: number;
  target_sdk: number | null;
  supported_architectures: string[];
  permissions: string[];
  download_size: number;
  sha256: string;
  release_notes: string | null;
  release_date: string | null;
  last_updated_at: string | null;
  github_repo_full_name: string | null;
  github_release_url: string | null;
  github_release_id: number | null;
  github_tag: string | null;
  rating_avg: number;
  rating_count: number;
  download_count: number;
  is_featured: boolean;
  is_editor_pick: boolean;
  is_free: boolean;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  category: PortalCategory | null;
  versions: PortalVersion[];
  screenshots: PortalScreenshot[];
};

export type PortalJob = {
  id: string;
  developer_id: string;
  application_id: string | null;
  application_name: string | null;
  release_url: string;
  status: 'queued' | 'processing' | 'published' | 'failed';
  error_message: string | null;
  validation_details: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type PortalReview = {
  id: string;
  application_id: string;
  application_name: string;
  user_id: string;
  author_name: string;
  rating: number;
  title: string | null;
  body: string | null;
  helpful_count: number;
  not_helpful_count: number;
  verified_install: boolean;
  developer_reply: string | null;
  developer_reply_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PortalTag = {
  id: number;
  slug: string;
  name: string;
};

export type PortalStats = {
  published: number;
  drafts: number;
  installs: number;
  rating: number;
  reviews: number;
  apps: number;
};

export type PortalDashboard = {
  developer: PortalDeveloper | null;
  applications: PortalApplication[];
  jobs: PortalJob[];
  reviews: PortalReview[];
  categories: PortalCategory[];
  tags: PortalTag[];
  stats: PortalStats | null;
};

export type PublishResult = {
  jobId: string;
  status: string;
  applicationId: string;
  message: string;
  errors: string[];
};

export async function developerApi<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error('Could not read your session. Sign in again.');
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sign in again to use the developer studio.');

  let response: Response;
  try {
    response = await fetch('/api/developer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new Error('Could not reach the developer studio service. Check your connection and try again.');
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok) {
    const message = typeof body.error === 'string' ? body.error : '';
    if (!message && response.status === 404) {
      throw new Error('The developer studio service is not available on this deployment yet.');
    }
    throw new Error(message || 'The developer studio request failed.');
  }

  return body as T;
}
