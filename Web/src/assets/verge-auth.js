/* Verge public auth helper — shared by /signup/ and /login/.
 * Picks the backend base by host so local dev hits localhost and
 * production hits the Railway API. */
(function () {
  var isLocal = ['localhost', '127.0.0.1'].indexOf(window.location.hostname) !== -1;
  window.VERGE_API_BASE = isLocal
    ? 'http://localhost:5000'
    : 'https://spade-academy-backend-production.up.railway.app';

  // Marketing and dashboard are separate applications. The session handoff
  // uses a URL fragment, which is not sent to servers or referrer headers.
  window.VERGE_PORTAL_URL = isLocal
    ? 'http://localhost:5173/guard/dashboard'
    : 'https://spade-academy-frontend-production.up.railway.app/guard/dashboard';

  var TOKEN_KEY = 'verge_session';

  window.VERGE_AUTH_STORE = function (payload) {
    try {
      localStorage.setItem(TOKEN_KEY, JSON.stringify({
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken,
        user: payload.user,
        organization: payload.organization || null
      }));
    } catch (e) {
      // Storage unavailable (private mode) — non-fatal for this release
    }
  };

  window.VERGE_AUTH_GET = function () {
    try {
      return JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
    } catch (e) {
      return null;
    }
  };

  window.VERGE_AUTH_CLEAR = function () {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* noop */ }
  };

  window.VERGE_PORTAL_REDIRECT = function (payload) {
    var handoff = {
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      user: payload.user || null
    };
    var encoded = btoa(unescape(encodeURIComponent(JSON.stringify(handoff))));
    window.location.href = window.VERGE_PORTAL_URL + '#verge-session=' + encodeURIComponent(encoded);
  };
})();
