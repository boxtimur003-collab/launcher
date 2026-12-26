/** Temporary diagnostic proposal, not hosted or authorized. */
export const TEMP_OWNER_DIAGNOSTIC_ENABLED = false;
export const TEMP_PERMIT_ID: string | null = null;
export const TEMP_PERMIT_EXPIRES_AT: number | null = null;
export const DIAGNOSTIC_ORIGIN = 'https://timurcall.web.app';
export const DIAGNOSTIC_PATH = '/owner-self-diagnostic/';
export const DIAGNOSTIC_SW_PROTOCOL = 'timor-owner-self-diag-v1';
export function isExactGuidanceRoute(href: string, secure: boolean, topLevel: boolean): boolean {
  if (!secure || !topLevel) return false;
  try {
    const u = new URL(href);
    return u.href === DIAGNOSTIC_ORIGIN + DIAGNOSTIC_PATH &&
      u.origin === DIAGNOSTIC_ORIGIN && u.pathname === DIAGNOSTIC_PATH &&
      !u.search && !u.hash && !u.username && !u.password;
  } catch { return false; }
}
export function diagnosticRouteFocused(): boolean {
  return isExactGuidanceRoute(location.href, isSecureContext, window.top === window.self) &&
    document.hasFocus() && !document.hidden;
}
