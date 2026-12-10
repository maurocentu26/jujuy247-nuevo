import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCategoryOrderPayload, moveItem } from '../lib/category-order.mjs';
import { sortCategoriesByPosition } from '../lib/directus.js';

test('assigns consecutive positions starting at 1 in the chosen order', () => {
  assert.deepEqual(buildCategoryOrderPayload([7, 2, 5]), {
    items: [{ id: 7, position: 1 }, { id: 2, position: 2 }, { id: 5, position: 3 }],
  });
});

test('accepts numeric strings', () => {
  assert.deepEqual(buildCategoryOrderPayload(['3', ' 1 ']).items, [{ id: 3, position: 1 }, { id: 1, position: 2 }]);
});

test('rejects empty, invalid and duplicated orders', () => {
  assert.ok(buildCategoryOrderPayload([]).error);
  assert.ok(buildCategoryOrderPayload(null).error);
  assert.ok(buildCategoryOrderPayload({ 0: 1 }).error);
  assert.ok(buildCategoryOrderPayload([1, 'abc']).error);
  assert.ok(buildCategoryOrderPayload([1, 0]).error);
  assert.ok(buildCategoryOrderPayload([1, 2.5]).error);
  assert.ok(buildCategoryOrderPayload([1, 2, 1]).error);
  assert.ok(buildCategoryOrderPayload([1, '1']).error);
});

test('the saved positions drive the order the site renders', () => {
  const categories = [{ id: 1, name: 'Deportes', position: 1 }, { id: 2, name: 'Política', position: 2 }];
  const { items } = buildCategoryOrderPayload([2, 1]);
  const saved = categories.map(c => ({ ...c, position: items.find(i => i.id === c.id).position }));
  assert.deepEqual(sortCategoriesByPosition(saved).map(c => c.id), [2, 1]);
});

test('moveItem moves entries without mutating the input', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(moveItem(list, 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveItem(list, 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(list, 0, 5), ['a', 'b', 'c']);
  assert.deepEqual(list, ['a', 'b', 'c']);
});
