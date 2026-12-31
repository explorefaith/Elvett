import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fail } from './errors.js';

export function env(name: string): string {
  const value = process.env[name];
  if (!value) fail(`The server is missing the ${name} variable.`, 500);
  return value;
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

export function supabaseCredentials(): { url: string; anonKey: string; serviceKey: string } {
  const url = env('SUPABASE_URL');
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!anonKey || !serviceKey) fail('The server is missing Supabase keys.', 500);
  return { url, anonKey, serviceKey };
}

export function createAdminClient(): SupabaseClient {
  const { url, serviceKey } = supabaseCredentials();
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function siteUrl(): string {
  return (process.env.SITE_URL || 'https://meowpack.vercel.app').replace(/\/+$/, '');
}

export function maxApkBytes(): number {
  const mb = Number(process.env.MAX_APK_MB || '80');
  const safe = Number.isFinite(mb) && mb >= 1 && mb <= 200 ? mb : 80;
  return Math.floor(safe * 1024 * 1024);
}

export const VERIFICATION_BUCKET = 'verification-artifacts';
