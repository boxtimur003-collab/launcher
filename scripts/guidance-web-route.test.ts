import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ENABLE_FIRST_PARTY_GUIDANCE_ROUTE,
  isExactGuidanceRoute,
} from '../src/guidance-web/routePolicy';
test('only exact top-level secure first-party help route is eligible; rollout remains false', () => {
  assert.equal(ENABLE_FIRST_PARTY_GUIDANCE_ROUTE, false);
  assert.equal(isExactGuidanceRoute('https://timurcall.web.app/help/', true, true), true);
  for (const x of [
    'http://timurcall.web.app/help/',
    'https://timurcall.web.app/help',
    'https://timurcall.web.app/help/?token=x',
    'https://timurcall.web.app/help/#state',
    'https://other.example.invalid/help/',
    'file:///help/',
    'https://user@timurcall.web.app/help/',
  ])
    assert.equal(isExactGuidanceRoute(x, true, true), false);
  assert.equal(isExactGuidanceRoute('https://timurcall.web.app/help/', true, false), false);
  assert.equal(isExactGuidanceRoute('https://timurcall.web.app/help/', false, true), false);
});
