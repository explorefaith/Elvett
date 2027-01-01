export type SeriesPoint = {
  day: string;
  views: number;
  downloads: number;
  saves: number;
  reviews: number;
  signups: number;
};

export type Overview = {
  generated_at: string;
  days: number;
  users: { total: number; new_7d: number; new_30d: number };
  developers: { total: number; linked: number; verified: number };
  apps: {
    total: number;
    published: number;
    draft: number;
    pending_review: number;
    rejected: number;
    suspended: number;
    demo: number;
    featured: number;
    editor_picks: number;
  };
  threats: {
    total: number;
    open: number;
    critical_open: number;
    high_open: number;
    medium_open: number;
    low_open: number;
    by_severity: Record<string, number>;
    by_category: { category: string; count: number }[];
  };
  reports: { total: number; revoked: number; this_month: number };
  queue: { manual_review: number; pending: number; failed_jobs: number; failed_builds_30d: number };
  feedback: { total: number; open: number };
  app_reports: { total: number; open: number };
  engagement: { downloads_lifetime: number; views_lifetime: number; saves_lifetime: number; reviews_lifetime: number };
  series: SeriesPoint[];
  series_previous: SeriesPoint[];
  top_apps_7d: { id: string; name: string; slug: string; views: number; downloads: number; score: number }[];
  issues: number;
};

export type Submission = {
  id: string;
  submission_ref: string;
  application_id: string | null;
  developer_id: string;
  developer_email: string | null;
  kind: string;
  status: string;
  decision: string | null;
  decision_reason: string | null;
  risk_score: number | null;
  package_name: string | null;
  version_name: string | null;
  version_code: number | null;
  apk_sha256: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  published_at: string | null;
  github_release_url: string | null;
  findings_by_severity: Record<string, number>;
};

export type AppRow = {
  id: string;
  name: string;
  slug: string;
  package_name: string;
  app_type: string;
  status: string;
  icon_url: string | null;
  version_name: string;
  download_count: number;
  view_count: number;
  rating_avg: number;
  rating_count: number;
  is_featured: boolean;
  is_editor_pick: boolean;
  is_demo_listing: boolean;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  developer: { id: string; name: string; slug: string; verified: boolean } | null;
  category: { id: number; name: string; slug: string } | null;
};

export type UserRow = {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
  email_confirmed_at: string | null;
  profile: { display_name: string; username: string | null; avatar_url: string | null } | null;
  developer: { id: string; name: string; slug: string; verified: boolean } | null;
  apps_published: number;
  apps_total: number;
  downloads: number;
  reviews: number;
  saves: number;
  views: number;
  last_active: string | null;
};

export type FeedbackRow = {
  id: string;
  user_id: string | null;
  email: string | null;
  category: string;
  body: string;
  page: string | null;
  status: string;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type AppReportRow = {
  id: string;
  application_id: string;
  reporter_user_id: string | null;
  reporter_email: string | null;
  reason: string;
  details: string | null;
  status: string;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
  application: { id: string; name: string; slug: string; icon_url: string | null; status: string; developer?: { id: string; name: string; slug: string } | null } | null;
};

export type Paged<T> = { rows: T[]; total: number; page: number; pageSize: number };
