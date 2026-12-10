import test from 'node:test';
import assert from 'node:assert/strict';
import { creditAndFeaturedFields, sourceUrlError } from '../lib/article-credits.mjs';

test('only sends the fields present in the payload', () => {
  assert.deepEqual(creditAndFeaturedFields({ title: 'x' }), {});
  assert.deepEqual(creditAndFeaturedFields({ home_featured: 1 }), { home_featured: true });
});

test('trims credits and turns empty values into null', () => {
  assert.deepEqual(
    creditAndFeaturedFields({ source_name: '  Télam  ', source_url: '', cover_credit: '   ', home_featured: false }),
    { source_name: 'Télam', source_url: null, cover_credit: null, home_featured: false }
  );
  assert.equal(creditAndFeaturedFields({ cover_credit: null }).cover_credit, null);
  assert.equal(creditAndFeaturedFields({ cover_credit: 'x'.repeat(400) }).cover_credit.length, 255);
});

test('validates the optional credits link', () => {
  assert.equal(sourceUrlError(null), '');
  assert.equal(sourceUrlError('https://www.telam.com.ar/nota'), '');
  assert.ok(sourceUrlError('javascript:alert(1)'));
  assert.ok(sourceUrlError('telam.com.ar'));
});
