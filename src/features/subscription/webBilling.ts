import type { WebBilling } from './webBillingTypes';

/** Native builds buy through the App Store / Google Play. Web uses `webBilling.web.ts`. */
export const webBilling: WebBilling | null = null;
