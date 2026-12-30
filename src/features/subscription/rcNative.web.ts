import type NativePurchases from 'react-native-purchases';
import type { PURCHASES_ERROR_CODE as NativeErrorCode } from 'react-native-purchases';

/**
 * Web stand-in for `rcNative.ts`. provider.ts never calls these on web
 * (`revenueCatApiKey()` is empty there), so any call is a programming error.
 */
function unavailable(): never {
  throw new Error('react-native-purchases is not available on web');
}

export const Purchases = new Proxy({}, { get: unavailable }) as typeof NativePurchases;
export const PURCHASES_ERROR_CODE = new Proxy({}, { get: unavailable }) as typeof NativeErrorCode;
export type { PurchasesError, PurchasesPackage } from 'react-native-purchases';
