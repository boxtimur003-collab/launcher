import { isExactGuidanceRoute } from './routePolicy';
import type { OwnGuidanceTransport } from '../renderer/social/helpTransportSelectionDraft';

/** Separate dormant UI choice; never selected by URL, environment or account. */
export const ENABLE_PRIVATE_GUIDANCE_ROUTE_UI = false;
export function guidanceRouteUiChoice(privateUi: boolean): Readonly<{
  transport: OwnGuidanceTransport;
  legacyEnrollment: boolean;
  existingSessionOnly: boolean;
}> {
  return privateUi
    ? Object.freeze({ transport: 'private', legacyEnrollment: false, existingSessionOnly: true })
    : Object.freeze({ transport: 'legacy', legacyEnrollment: true, existingSessionOnly: false });
}
export type GuidanceRoutePresence = Readonly<{
  href: string;
  secure: boolean;
  topLevel: boolean;
  visible: boolean;
  focused: boolean;
}>;
function foreground(s: GuidanceRoutePresence): boolean {
  return s.visible === true && s.focused === true && isExactGuidanceRoute(s.href, s.secure, s.topLevel);
}
export function privateRouteMayAct(
  s: GuidanceRoutePresence,
  trustedClick: boolean,
  userActivation: boolean,
): boolean {
  return trustedClick === true && userActivation === true && foreground(s);
}
export function privateRouteMayApply(
  s: GuidanceRoutePresence,
  sameEpoch: boolean,
  sameUser: boolean,
): boolean {
  return sameEpoch === true && sameUser === true && foreground(s);
}
