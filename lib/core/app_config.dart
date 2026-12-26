class AppConfig {
  const AppConfig._();

  static const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://placeholder.supabase.co',
  );
  static const supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'not-configured',
  );
  static const portalApiUrl = String.fromEnvironment(
    'PORTAL_API_URL',
    defaultValue: 'https://elvett.vercel.app/api/developer',
  );

  static bool get isConfigured =>
      supabaseUrl.startsWith('https://') &&
      !supabaseUrl.contains('placeholder') &&
      supabaseAnonKey.length > 20;
}
