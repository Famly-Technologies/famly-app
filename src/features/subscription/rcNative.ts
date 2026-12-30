/**
 * react-native-purchases (App Store / Google Play). Native builds only:
 * `rcNative.web.ts` keeps this SDK out of the web bundle, where RevenueCat
 * Web Billing (`webBilling.web.ts`) is used instead.
 */
export { default as Purchases, PURCHASES_ERROR_CODE } from 'react-native-purchases';
export type { PurchasesError, PurchasesPackage } from 'react-native-purchases';
