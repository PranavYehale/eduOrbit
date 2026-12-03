import { BRAND as SHARED } from '@eduorbit/shared';
/** Brand is configurable via NEXT_PUBLIC_BRAND_NAME without touching components. */
export const BRAND = { ...SHARED, name: process.env.NEXT_PUBLIC_BRAND_NAME || SHARED.name };
