import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutParagraphs, layoutText, MAX_SLIDES, textBlockTop } from '../lib/flyer/layout.mjs';
import {
  carouselBlockReason,
  claroFrame,
  coverPhotoFrame,
  coverTexts,
  franjaPanelTop,
  newSlide,
  normalizeSlides,
  normalizeTemplate,
  slideGeometry,
  slideShift,
  TEMPLATES,
  templateGeometry,
  textBox,
} from '../lib/flyer/templates.mjs';
import { markdownBlocks, markdownToSlides } from '../lib/flyer/carousel.mjs';
import { createZip, crc32 } from '../lib/flyer/zip.mjs';

const measure = (text, font) => text.length * Number(/(\d+)px/.exec(font)[1]) * 0.53;

test('there are five cover templates and unknown ids fall back to the classic one', () => {
  assert.equal(TEMPLATES.length, 5);
  assert.equal(new Set(TEMPLATES.map(template => template.id)).size, 5);
  assert.equal(normalizeTemplate('franja'), 'franja');
  assert.equal(normalizeTemplate('inventado'), 'clasico');
  assert.equal(normalizeTemplate(undefined), 'clasico');
});

test('every template fits long text inside its own box, below the top labels', () => {
  const title = 'palabra '.repeat(45).trim();
  const excerpt = 'bajada '.repeat(40).trim();
  for (const { id } of TEMPLATES) {
    const layout = layoutText(coverTexts(id, { title, excerpt, showExcerpt: true }), measure, 'x', textBox(id));
    const { bottom } = templateGeometry(id);
    assert.equal(layout.textOverflow, false, id);
    assert.equal(layout.titleLines.join(' '), title, id);
    assert.ok(textBlockTop(layout, bottom) >= 280, id);
  }
});

test('the quote template signs the excerpt with a dash only once', () => {
  assert.equal(coverTexts('cita', { title: 'T', excerpt: 'Carlos Sadir', showExcerpt: true }).excerpt, '— Carlos Sadir');
  assert.equal(coverTexts('cita', { title: 'T', excerpt: '— Carlos Sadir', showExcerpt: true }).excerpt, '— Carlos Sadir');
  assert.equal(coverTexts('clasico', { title: 'T', excerpt: 'Bajada', showExcerpt: true }).excerpt, 'Bajada');
  assert.equal(coverTexts('cita', { title: 'T', excerpt: 'Carlos', showExcerpt: false }).excerpt, '');
});

test('split and framed templates give the photo less room as the text grows', () => {
  const short = layoutText({ title: 'Título breve' }, measure, 'x', textBox('franja'));
  const long = layoutText({ title: 'palabra '.repeat(40) }, measure, 'x', textBox('franja'));
  assert.ok(franjaPanelTop(long) < franjaPanelTop(short));
  assert.ok(franjaPanelTop(long) >= 420);
  assert.equal(coverPhotoFrame('franja', short).height, franjaPanelTop(short));

  const claroShort = claroFrame(layoutText({ title: 'Título breve' }, measure, 'x', textBox('claro')));
  const claroLong = claroFrame(layoutText({ title: 'palabra '.repeat(40) }, measure, 'x', textBox('claro')));
  assert.ok(claroLong.height < claroShort.height);
  assert.ok(claroLong.height >= 410);
  assert.equal(coverPhotoFrame('clasico', short).height, 1350);
});

test('slide text keeps paragraphs, shrinks to fit and never loses words', () => {
  const geometry = slideGeometry({ hasPhoto: true, hasHeading: true });
  const text = `${'uno '.repeat(30).trim()}\n${'dos '.repeat(30).trim()}`;
  const body = layoutParagraphs(text, measure, 'x', geometry.box);
  assert.equal(body.overflow, false);
  assert.ok(body.height <= geometry.box.maxHeight);
  assert.equal(body.lines.filter(line => line.gapBefore).length, 1);
  assert.equal(body.lines.map(line => line.text).join(' '), `${'uno '.repeat(30)}${'dos '.repeat(30)}`.trim());

  const short = layoutParagraphs('Una frase corta.', measure, 'x', slideGeometry({ hasPhoto: false, hasHeading: false }).box);
  assert.equal(short.size, 54);
});

test('slides without a photo center a short block vertically', () => {
  const noPhoto = slideGeometry({ hasPhoto: false, hasHeading: true });
  const body = layoutParagraphs('Una frase corta.', measure, 'x', noPhoto.box);
  assert.ok(slideShift(noPhoto, body) > 0);
  const withPhoto = slideGeometry({ hasPhoto: true, hasHeading: true });
  assert.equal(slideShift(withPhoto, body), 0);
  assert.equal(withPhoto.photoFrame.height, 620);
});

test('markdown becomes plain text blocks with headings kept apart', () => {
  const blocks = markdownBlocks('Primer **párrafo** con [enlace](https://x.com).\n\n## Qué pasó\n\nTexto _clave_.\n\n![foto](https://x/y.jpg)\n\nhttps://youtu.be/abc\n\n- uno\n- dos');
  assert.deepEqual(blocks, [
    { type: 'text', text: 'Primer párrafo con enlace.' },
    { type: 'heading', text: 'Qué pasó' },
    { type: 'text', text: 'Texto clave.' },
    { type: 'text', text: '• uno • dos' },
  ]);
});

test('the article body is grouped into slides by headings and length', () => {
  const paragraph = 'Esta es una oración del desarrollo de la nota. '.repeat(4).trim();
  const markdown = `${paragraph}\n\n${paragraph}\n\n## Repercusiones\n\n${paragraph}`;
  const { slides, truncated } = markdownToSlides(markdown, { maxChars: 420 });
  assert.equal(truncated, false);
  assert.equal(slides.length, 2);
  assert.equal(slides[0].heading, '');
  assert.ok(slides[0].text.includes('\n'));
  assert.equal(slides[1].heading, 'Repercusiones');
  assert.ok(slides.every(slide => slide.text.length <= 420));
});

test('a very long paragraph is split between sentences and long notes are truncated', () => {
  const long = 'Oración número uno del texto. '.repeat(40).trim();
  const { slides } = markdownToSlides(long, { maxChars: 300, maxSlides: 20 });
  assert.ok(slides.length > 1);
  assert.ok(slides.every(slide => slide.text.length <= 300 && slide.text.endsWith('.')));
  assert.equal(slides.map(slide => slide.text).join(' '), long);

  const capped = markdownToSlides(long, { maxChars: 300, maxSlides: 2 });
  assert.equal(capped.slides.length, 2);
  assert.equal(capped.truncated, true);
  assert.deepEqual(markdownToSlides('', {}).slides, []);
});

test('saved slides are sanitized and keep their ids', () => {
  const slides = normalizeSlides([{ id: 'a1', heading: 'H', text: 'T', photo: 'cover' }, { photo: 'inventada' }, null, 'x'], 5);
  assert.equal(slides.length, 2);
  assert.equal(slides[0].id, 'a1');
  assert.equal(slides[1].photo, 'none');
  assert.ok(slides[1].id);
  assert.deepEqual(normalizeSlides('nada'), []);
  assert.notEqual(newSlide().id, newSlide().id);
  assert.equal(MAX_SLIDES, 20);
});

test('the carousel cannot be exported with empty slides or missing uploads', () => {
  const ok = newSlide({ text: 'Texto' });
  assert.equal(carouselBlockReason([ok], () => false), '');
  assert.match(carouselBlockReason([ok, newSlide()], () => false), /placa 3 está vacía/);
  const upload = newSlide({ text: 'T', photo: 'upload' });
  assert.match(carouselBlockReason([upload], () => false), /foto de la placa 2/);
  assert.equal(carouselBlockReason([upload], id => id === upload.id), '');
});

test('the zip holds every file intact and readable', () => {
  const files = [
    { name: '01.png', data: new Uint8Array([1, 2, 3, 4]) },
    { name: '02.png', data: new TextEncoder().encode('placa dos') },
  ];
  const zip = Buffer.from(createZip(files, new Date(2026, 11, 25, 10, 30)));
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 2);

  let offset = zip.readUInt32LE(end + 16);
  for (const file of files) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50);
    const size = zip.readUInt32LE(offset + 24);
    const nameLength = zip.readUInt16LE(offset + 28);
    const local = zip.readUInt32LE(offset + 42);
    assert.equal(zip.toString('utf8', offset + 46, offset + 46 + nameLength), file.name);
    const dataStart = local + 30 + zip.readUInt16LE(local + 26);
    const data = zip.subarray(dataStart, dataStart + size);
    assert.deepEqual(new Uint8Array(data), file.data);
    assert.equal(zip.readUInt32LE(offset + 16), crc32(file.data));
    offset += 46 + nameLength;
  }
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});
