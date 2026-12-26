export const HELP_APP_ORIGIN = 'https://timurcall.web.app';
export const HELP_APP_PATH = '/help/';
// Deployment must explicitly approve HostVDS origin/CSP, SW bypass and tests.
export const ENABLE_FIRST_PARTY_GUIDANCE_ROUTE = false;
export function isExactGuidanceRoute(href: string, secure: boolean, topLevel: boolean): boolean {
  if (!secure || !topLevel) return false;
  try {
    const u = new URL(href);
    return (
      u.href === HELP_APP_ORIGIN + HELP_APP_PATH &&
      u.origin === HELP_APP_ORIGIN &&
      u.pathname === HELP_APP_PATH &&
      !u.search &&
      !u.hash &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}
