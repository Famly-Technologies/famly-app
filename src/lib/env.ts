/**
 * Public runtime configuration. Only EXPO_PUBLIC_* values are bundled into the
 * app — never put service-role keys or other secrets here.
 */

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const env = {
  supabaseUrl: url,
  supabaseAnonKey: anonKey,
  /** Public web URL used in invitation links (optional). */
  inviteBaseUrl: process.env.EXPO_PUBLIC_INVITE_BASE_URL ?? '',
  /**
   * Mock billing UI is only ever shown in __DEV__ builds AND when this flag is
   * set. The server additionally refuses unless app_config.allow_mock_billing.
   */
  enableMockBilling: __DEV__ && process.env.EXPO_PUBLIC_ENABLE_MOCK_BILLING === 'true',
  /**
   * RevenueCat Test Store key (development builds only). The SDK refuses to run a
   * Test Store key in release builds, so it is ignored outside __DEV__.
   */
  revenueCatTestStoreKey: __DEV__ ? (process.env.EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY ?? '') : '',
  revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '',
  revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '',
  /** RevenueCat Web Billing public key (web build only; payments processed by Stripe). */
  revenueCatWebKey: process.env.EXPO_PUBLIC_REVENUECAT_WEB_KEY ?? '',
  easProjectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? '',
} as const;

export const isSupabaseConfigured = /^https?:\/\//.test(url) && anonKey.length > 20;
