import type { SupabaseClient } from '@supabase/supabase-js';

export type ListingForPublish = {
  id: string;
  status: string;
  github_release_url: string | null;
  sha256: string;
  version_name: string;
};

export type PublishBlocker = { message: string; status: number };

/**
 * The one rule that decides whether a listing may go live: it needs a verified
 * release and the current APK hash must have passed automated verification.
 * Returns null when publishing is allowed, otherwise the reason to show.
 * Shared by the developer studio (`set-listing-status`) and the admin panel.
 */
export async function publishBlocker(admin: SupabaseClient, app: ListingForPublish): Promise<PublishBlocker | null> {
  let hasVerifiedRelease = Boolean(app.github_release_url);
  if (!hasVerifiedRelease) {
    const { data: currentVersion } = await admin
      .from('application_versions')
      .select('apk_download_url')
      .eq('application_id', app.id)
      .eq('is_current', true)
      .maybeSingle();
    hasVerifiedRelease = Boolean(currentVersion?.apk_download_url);
  }
  if (!hasVerifiedRelease || app.sha256.length !== 64 || !app.version_name) {
    return { message: 'This listing has no verified release yet. Sync a GitHub release before publishing.', status: 400 };
  }
  const { data: approval } = await admin
    .from('verification_submissions')
    .select('id, status')
    .eq('application_id', app.id)
    .eq('status', 'approved')
    .eq('apk_sha256', app.sha256)
    .order('completed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!approval) {
    return {
      message: 'This listing has not passed automated security verification yet. Submit the release for verification before publishing.',
      status: 409,
    };
  }
  return null;
}
