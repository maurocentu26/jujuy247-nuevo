import test from 'node:test';
import assert from 'node:assert/strict';
import { coverRect, exportBlockReason, FLYER, flyerFileName, isLowResolution, layoutText, textBlockTop, wrapText } from '../lib/flyer/layout.mjs';

// Ancho simulado de 0,53 em por carácter: en la referencia, 27 caracteres a 60 px ocupan unos 868 px.
const measure = (text, font) => text.length * Number(/(\d+)px/.exec(font)[1]) * 0.53;

test('text wraps by words and never drops content', () => {
  const lines = wrapText('La Renga y el emotivo homenaje', 200, text => text.length * 20);
  assert.deepEqual(lines, ['La Renga y', 'el emotivo', 'homenaje']);
  assert.deepEqual(wrapText('   ', 200, () => 0), []);
});

test('a short title keeps the size of the reference', () => {
  const layout = layoutText({ title: 'La Renga y el emotivo homenaje al "Indio" Solari.' }, measure);
  assert.equal(layout.titleSize, 60);
  assert.equal(layout.titleLines.length, 2);
  assert.equal(layout.textOverflow, false);
});

test('titles do not end with a single orphan word', () => {
  const { titleLines } = layoutText({ title: 'Gimnasia de Jujuy sumó tres puntos clave como local' }, measure);
  assert.ok(titleLines.length >= 2);
  assert.ok(titleLines.at(-1).includes(' '));
  assert.equal(titleLines.join(' '), 'Gimnasia de Jujuy sumó tres puntos clave como local');
});

test('longer titles shrink before overflowing', () => {
  const layout = layoutText({ title: 'palabra '.repeat(15) }, measure);
  assert.ok(layout.titleSize < 60);
  assert.ok(layout.titleLines.length <= 4);
  assert.equal(layout.textOverflow, false);
});

// Alto que ocupa el bloque de texto en el lienzo.
const blockHeight = layout => 1110 - textBlockTop(layout, 1110);

test('very long titles keep every word and fit by getting smaller', () => {
  const title = 'palabra '.repeat(40).trim();
  const layout = layoutText({ title }, measure);
  assert.ok(layout.titleSize < 44);
  assert.equal(layout.titleLines.join(' '), title);
  assert.equal(layout.textOverflow, false);
  assert.ok(blockHeight(layout) <= 820);
});

test('a single word wider than the flyer shrinks until it fits on one line', () => {
  const layout = layoutText({ title: 'x'.repeat(60) }, measure);
  assert.deepEqual(layout.titleLines, ['x'.repeat(60)]);
  assert.equal(layout.textOverflow, false);
});

test('a word too wide even at the minimum size is split instead of overflowing', () => {
  const layout = layoutText({ title: 'x'.repeat(200) }, measure);
  assert.ok(layout.titleLines.length > 1);
  assert.equal(layout.titleLines.join(''), 'x'.repeat(200));
  assert.ok(layout.titleLines.every(line => measure(line, `600 ${layout.titleSize}px x`) <= 880));
});

test('the excerpt is optional and has no line limit', () => {
  assert.deepEqual(layoutText({ title: 'Título', excerpt: '  ' }, measure).excerptLines, []);
  const excerpt = 'palabra '.repeat(60).trim();
  const layout = layoutText({ title: 'Título', excerpt }, measure);
  assert.ok(layout.excerptLines.length > 2);
  assert.equal(layout.excerptLines.join(' '), excerpt);
  assert.equal(layout.textOverflow, false);
});

test('a short title with a short excerpt keeps the reference sizes', () => {
  const layout = layoutText({ title: 'Título breve', excerpt: 'Una bajada corta' }, measure);
  assert.equal(layout.titleSize, 60);
  assert.equal(layout.excerptSize, 30);
});

test('only absurd amounts of text are flagged, and they still lay out', () => {
  const layout = layoutText({ title: 'palabra '.repeat(1500) }, measure);
  assert.equal(layout.textOverflow, true);
  assert.equal(layout.titleSize, 18);
});

test('the photo always covers the flyer and offsets are clamped', () => {
  const landscape = coverRect(2000, 1000);
  assert.equal(landscape.height, FLYER.height);
  assert.equal(landscape.y, 0);

  const moved = coverRect(2000, 1000, { x: 99999, y: 99999 });
  assert.equal(moved.x, 0);
  assert.equal(moved.y, 0);

  const zoomed = coverRect(1080, 1350, { zoom: 2, x: -99999, y: -99999 });
  assert.equal(zoomed.x + zoomed.width, FLYER.width);
  assert.equal(zoomed.y + zoomed.height, FLYER.height);
});

test('low resolution is flagged only when enlargement becomes visible', () => {
  assert.equal(isLowResolution(coverRect(2160, 2700)), false);
  assert.equal(isLowResolution(coverRect(1200, 800)), false);
  assert.equal(isLowResolution(coverRect(800, 600)), true);
  assert.equal(isLowResolution(coverRect(1080, 1350, { zoom: 2 })), true);
});

test('the text block grows upward from its base', () => {
  const short = layoutText({ title: 'Título breve' }, measure);
  const long = layoutText({ title: 'palabra '.repeat(15), excerpt: 'Una bajada corta' }, measure);
  assert.equal(textBlockTop(short, 1110), 1110 - 72);
  assert.ok(textBlockTop(long, 1110) < textBlockTop(short, 1110));
});

test('export reasons appear in the order the editor can fix them', () => {
  assert.match(exportBlockReason({ hasContent: false }), /noticia o creá un flyer libre/);
  assert.match(exportBlockReason({ hasContent: true, hasPhoto: true, title: ' ' }), /título/);
  assert.match(exportBlockReason({ hasContent: true, hasPhoto: false, title: 'T' }), /foto/);
  assert.equal(exportBlockReason({ hasContent: true, hasPhoto: true, title: 'palabra '.repeat(80) }), '');
});

test('file names are safe and identify the format', () => {
  assert.equal(flyerFileName('La Renga: homenaje ñandú', 'png'), 'jujuy247-la-renga-homenaje-nandu-4x5.png');
  assert.equal(flyerFileName('', 'webp'), 'jujuy247-flyer-4x5.webp');
  assert.equal(flyerFileName('Corte de agua en el barrio Centro este sábado por obras de la red', 'png'), 'jujuy247-corte-de-agua-en-el-barrio-centro-este-sabado-por-obras-de-4x5.png');
});

test('flyer photos default to color and old drafts do not stay in black and white', async () => {
  const { DEFAULT_FILTER, PHOTO_FILTERS, normalizeFilter } = await import('../lib/flyer/filters.mjs');
  assert.equal(DEFAULT_FILTER, 'color');
  assert.equal(PHOTO_FILTERS[0].id, 'color');
  assert.equal(normalizeFilter(undefined), 'color');
  assert.equal(normalizeFilter('bw'), 'bw');
  assert.equal(normalizeFilter('instagram'), 'color');
});
