import test from 'node:test';
import assert from 'node:assert/strict';
import { splitCaptionCredit, creditLabel } from '../lib/image-credit.mjs';

test('text without a bar is only a caption (old articles)', () => {
  assert.deepEqual(splitCaptionCredit('Ezequiel Atauche junto a Daniel Scioli'), { caption: 'Ezequiel Atauche junto a Daniel Scioli', credit: '' });
});

test('caption and credit separated by a bar', () => {
  assert.deepEqual(splitCaptionCredit('Momento de la firma | Prensa Gobierno'), { caption: 'Momento de la firma', credit: 'Prensa Gobierno' });
});

test('only the first bar separates', () => {
  assert.deepEqual(splitCaptionCredit('A | B | C'), { caption: 'A', credit: 'B | C' });
});

test('credit only', () => {
  assert.deepEqual(splitCaptionCredit(' | Juan Pérez'), { caption: '', credit: 'Juan Pérez' });
});

test('leftover placeholders are never shown', () => {
  assert.deepEqual(splitCaptionCredit('Epígrafe'), { caption: '', credit: '' });
  assert.deepEqual(splitCaptionCredit('Epígrafe | Crédito'), { caption: '', credit: '' });
  assert.deepEqual(splitCaptionCredit('Vecinos en la plaza | Crédito'), { caption: 'Vecinos en la plaza', credit: '' });
});

test('a typed "Foto:" prefix is not duplicated', () => {
  assert.equal(splitCaptionCredit('Plaza | Foto: Télam').credit, 'Télam');
  assert.equal(creditLabel('Télam'), 'Foto: Télam');
  assert.equal(creditLabel('Foto: Télam'), 'Foto: Télam');
  assert.equal(creditLabel('  '), '');
});

test('empty and odd input', () => {
  assert.deepEqual(splitCaptionCredit(undefined), { caption: '', credit: '' });
  assert.deepEqual(splitCaptionCredit('  muchos   espacios  |  x  '), { caption: 'muchos espacios', credit: 'x' });
});
