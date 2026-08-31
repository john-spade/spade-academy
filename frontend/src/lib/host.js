/**
 * Which of the two Verge surfaces this page is.
 *
 * One build serves both, told apart by hostname rather than by path:
 *
 *   localhost:5173        customers — personal learners and employer admins
 *   admin.localhost:5173  Verge staff — the operator console
 *
 * The split is deliberate. Staff screens carry every customer's data at once
 * — accounts, organizations, revenue — and keeping them on their own origin
 * means a customer's browser never loads that application at all, rather than
 * loading it and relying on a route guard to hide it. The server still
 * authorizes every request on its own; this is the outer of two locks, not a
 * replacement for the inner one.
 */

const STAFF_PREFIX = 'admin.';

/** True on the staff origin. */
export const isStaffHost = () =>
    typeof window !== 'undefined' && window.location.hostname.startsWith(STAFF_PREFIX);

/**
 * The same page's address on the other surface.
 *
 * Derived from the current hostname rather than hard-coded, so it holds in
 * development (admin.localhost ↔ localhost) and in production
 * (admin.vergeacademy.com ↔ vergeacademy.com) without a second config.
 */
const swapHost = (toStaff) => {
    const { protocol, hostname, port } = window.location;
    const target = toStaff
        ? (hostname.startsWith(STAFF_PREFIX) ? hostname : STAFF_PREFIX + hostname)
        : hostname.replace(new RegExp(`^${STAFF_PREFIX}`), '');
    return `${protocol}//${target}${port ? `:${port}` : ''}`;
};

/** Origin of the customer app, from wherever this is called. */
export const customerOrigin = () => swapHost(false);

/** Origin of the staff console, from wherever this is called. */
export const staffOrigin = () => swapHost(true);
