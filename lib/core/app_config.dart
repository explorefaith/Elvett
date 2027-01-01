class AppConfig {
  const AppConfig._();

  /// Android application ID of MeowPack itself. Kept from before the rebrand
  /// so installed users keep receiving updates.
  static const androidPackageId = 'com.elvett.app';

  // Public Android client values: the anon key is protected by Supabase RLS and
  // safe to ship in the APK. Override at build time with --dart-define when
  // pointing the app at another project.
  static const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://khoksxqelgrnxsbgwvcb.supabase.co',
  );
  static const supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtob2tzeHFlbGdybnhzYmd3dmNiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyMTYyMTUsImV4cCI6MjExMzc5MjIxNX0.DkP7SfZEVGk6YhNX2wwqRglr3Ed3tzy_6hTnYqkaD0g',
  );
  static const portalApiUrl = String.fromEnvironment(
    'PORTAL_API_URL',
    defaultValue: 'https://meowpack.vercel.app/api/developer',
  );
  static const studioApiUrl = String.fromEnvironment(
    'STUDIO_API_URL',
    defaultValue: 'https://meowpack.vercel.app/api/studio',
  );
  static const portalWebUrl = String.fromEnvironment(
    'PORTAL_WEB_URL',
    defaultValue: 'https://meowpack.vercel.app',
  );

  static bool get isConfigured =>
      supabaseUrl.startsWith('https://') &&
      !supabaseUrl.contains('placeholder') &&
      supabaseAnonKey.length > 20;
}
