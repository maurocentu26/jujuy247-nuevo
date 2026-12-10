import test from 'node:test';
import assert from 'node:assert/strict';
import { homeFeaturedStatus, pickHomeFeatured, homeFeaturedQueryFloor } from '../lib/home-featured.mjs';

// Directus guarda la fecha sin zona; el sitio la interpreta como hora de Argentina (-03:00).
const now = new Date('2026-12-10T21:00:00Z'); // 18:00 en Argentina
const at = hoursAgo => {
  const d = new Date(now.getTime() - hoursAgo * 3600_000 - 3 * 3600_000);
  return d.toISOString().slice(0, 19); // naive, hora argentina
};
const art = (id, hoursAgo, extra = {}) => ({ id, home_featured: true, status: 'published', published_at: at(hoursAgo), ...extra });

test('active within 24 hours of publication', () => {
  const status = homeFeaturedStatus(art(1, 23.9), now);
  assert.equal(status.state, 'active');
  assert.equal(status.expiresAt.getTime(), now.getTime() + 0.1 * 3600_000);
});

test('expires after 24 hours', () => {
  assert.equal(homeFeaturedStatus(art(1, 24 + 1 / 60), now).state, 'expired');
});

test('unmarked articles are off', () => {
  assert.equal(homeFeaturedStatus(art(1, 1, { home_featured: false }), now).state, 'off');
});

test('drafts and future dates are pending, never active', () => {
  assert.equal(homeFeaturedStatus(art(1, 1, { status: 'draft' }), now).state, 'pending');
  assert.equal(homeFeaturedStatus(art(1, -2), now).state, 'pending');
  assert.equal(homeFeaturedStatus(art(1, 1, { published_at: null }), now).state, 'pending');
});

test('picks the most recent active one', () => {
  const picked = pickHomeFeatured([art(1, 5), art(2, 2), art(3, 30), art(4, 1, { home_featured: false })], now);
  assert.equal(picked.id, 2);
  assert.equal(pickHomeFeatured([art(3, 30)], now), null);
  assert.equal(pickHomeFeatured(null, now), null);
});

test('query floor leaves room before the 24 h window', () => {
  const floor = homeFeaturedQueryFloor(now);
  assert.match(floor, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  assert.ok(floor < at(24));
});

test('query floor is written in Argentina time, like Directus stores dates', () => {
  assert.equal(homeFeaturedQueryFloor(new Date('2026-12-10T21:30:00Z')), '2026-12-09T06:00:00');
});
