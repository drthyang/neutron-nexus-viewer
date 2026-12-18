import assert from 'node:assert/strict';
import test from 'node:test';

import { acceptsReplyFrom, nebula3dUrl, SITE_ORIGINS } from '../js/nebula3d-link.js';

test('Open in NEBULA3D opens NEBULA3D on the viewer\'s own site', () => {
  // The site's current origin: same origin, so no redirect and the BroadcastChannel path.
  assert.equal(nebula3dUrl('', 'https://drthyang.com/neutron-nexus-viewer/'), 'https://drthyang.com/nebula3d/');
  assert.equal(nebula3dUrl('?demo', 'https://drthyang.com/neutron-nexus-viewer/?demo'), 'https://drthyang.com/nebula3d/');
  // The old origin, should the site ever be served there again.
  assert.equal(nebula3dUrl('', 'https://drthyang.github.io/neutron-nexus-viewer/'), 'https://drthyang.github.io/nebula3d/');
  // Anywhere else (a local copy of the viewer): the deployed NEBULA3D on the current origin.
  assert.equal(nebula3dUrl('', 'http://localhost:8000/'), 'https://drthyang.com/nebula3d/');
  assert.equal(SITE_ORIGINS[0], 'https://drthyang.com');
});

test('?nebula3d= still points it at another deployment', () => {
  const here = 'https://drthyang.com/neutron-nexus-viewer/';
  assert.equal(nebula3dUrl('?nebula3d=http://localhost:5173/', here), 'http://localhost:5173/');
  assert.equal(nebula3dUrl('?nebula3d=/nebula3d/', 'http://localhost:8000/viewer/'), 'http://localhost:8000/nebula3d/');
});

test('a reply is taken from the origin opened, or from the site\'s other origin after a redirect', () => {
  assert.equal(acceptsReplyFrom('https://drthyang.com', 'https://drthyang.com'), true);
  assert.equal(acceptsReplyFrom('http://localhost:5173', 'http://localhost:5173'), true);
  // Opened at the old origin, redirected to the new one (the hand-off that hung).
  assert.equal(acceptsReplyFrom('https://drthyang.com', 'https://drthyang.github.io'), true);
  assert.equal(acceptsReplyFrom('https://drthyang.github.io', 'https://drthyang.com'), true);
  // Never another site, and never the site's origin for a tab opened elsewhere.
  assert.equal(acceptsReplyFrom('https://evil.example', 'https://drthyang.com'), false);
  assert.equal(acceptsReplyFrom('https://evil.example', 'https://drthyang.github.io'), false);
  assert.equal(acceptsReplyFrom('https://drthyang.com', 'http://localhost:5173'), false);
  assert.equal(acceptsReplyFrom('http://drthyang.com', 'https://drthyang.com'), false);
});
