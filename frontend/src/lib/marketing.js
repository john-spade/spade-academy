/**
 * The marketing site and the dashboard are separate applications on separate
 * origins. This is the single place that knows where the marketing site lives,
 * so a deploy only has to set VITE_MARKETING_URL once.
 *
 * Local development points at the Eleventy dev server on :8080; anything else
 * falls back to the public site.
 */
const base = (import.meta.env.VITE_MARKETING_URL || 'https://vergeacademy.com').replace(/\/+$/, '');

/** Absolute URL for a marketing-site path. Pass a leading slash. */
export const marketingUrl = (path = '/') => `${base}${path}`;

export const MARKETING_HOME = marketingUrl('/');
export const MARKETING_TERMS = marketingUrl('/terms/');
export const MARKETING_PRIVACY = marketingUrl('/privacy/');
export const MARKETING_CONTACT = marketingUrl('/contact/');
export const MARKETING_PRICING = marketingUrl('/pricing/');
export const MARKETING_RESOURCES = marketingUrl('/resources/');

export default marketingUrl;
