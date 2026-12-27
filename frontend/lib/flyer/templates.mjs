// Diseños de portada y geometría de las placas del carrusel. Sin dependencias del navegador.
import { CLASSIC_BOX, FLYER, FULL_FRAME, LEVELS, TEXT_BOTTOM, textBlockTop } from './layout.mjs';

export const TEMPLATES = Object.freeze([
  { id: 'clasico', label: 'Clásico', hint: 'Foto completa y título abajo', theme: 'dark' },
  { id: 'franja', label: 'Franja', hint: 'Foto arriba y título sobre un bloque negro', theme: 'dark' },
  { id: 'urgente', label: 'Último momento', hint: 'Banda roja y titular resaltado', theme: 'dark' },
  { id: 'cita', label: 'Declaración', hint: 'Una frase entre comillas y quién la dijo', theme: 'dark' },
  { id: 'claro', label: 'Recuadro claro', hint: 'Fondo blanco con la foto enmarcada', theme: 'light' },
]);

export const DEFAULT_TEMPLATE = 'clasico';

export function normalizeTemplate(id) {
  return TEMPLATES.some(template => template.id === id) ? id : DEFAULT_TEMPLATE;
}

export function templateTheme(id) {
  return TEMPLATES.find(template => template.id === normalizeTemplate(id)).theme;
}

// En el titular resaltado cada línea lleva su recuadro: el interlineado deja aire entre ellos.
const HIGHLIGHT_LEVELS = Object.freeze(LEVELS.map(level => ({ ...level, line: Math.round(level.size * 1.42) })));

// Para cada diseño: caja del texto, base desde la que crece y borde izquierdo.
const GEOMETRY = {
  clasico: { box: CLASSIC_BOX, bottom: TEXT_BOTTOM, left: 80 },
  franja: {
    box: { ...CLASSIC_BOX, width: 920, maxHeight: 1160 - 540, titleWeight: 800 },
    bottom: 1160,
    left: 80,
  },
  urgente: {
    box: { ...CLASSIC_BOX, width: 860, maxHeight: 1130 - 340, levels: HIGHLIGHT_LEVELS, titleWeight: 800 },
    bottom: 1130,
    left: 100,
  },
  cita: {
    box: { ...CLASSIC_BOX, width: 830, maxHeight: 1120 - 440, titleWeight: 600, excerptWeight: 700 },
    bottom: 1120,
    left: 136,
  },
  claro: {
    box: { ...CLASSIC_BOX, width: 900, maxHeight: 1150 - 620, titleWeight: 700 },
    bottom: 1150,
    left: 90,
  },
};

export function templateGeometry(id) {
  return GEOMETRY[normalizeTemplate(id)];
}

export function textBox(id) {
  return templateGeometry(id).box;
}

// Alto del bloque negro de «Franja»: acompaña al texto, sin bajar de 420 px de foto.
export function franjaPanelTop(layout) {
  const textTop = layout ? textBlockTop(layout, GEOMETRY.franja.bottom) : 900;
  return Math.max(420, Math.min(840, textTop - 100));
}

// Recuadro de la foto en «Recuadro claro»: se achica cuando el texto necesita lugar.
export function claroFrame(layout) {
  const textTop = layout ? textBlockTop(layout, GEOMETRY.claro.bottom) : 900;
  const bottom = Math.max(560, Math.min(880, textTop - 50));
  return { x: 60, y: 150, width: FLYER.width - 120, height: bottom - 150 };
}

// Zona que cubre la foto de la portada.
export function coverPhotoFrame(id, layout) {
  const template = normalizeTemplate(id);
  if (template === 'franja') return { x: 0, y: 0, width: FLYER.width, height: franjaPanelTop(layout) };
  if (template === 'claro') return claroFrame(layout);
  return FULL_FRAME;
}

export function excerptLabel(id) {
  return normalizeTemplate(id) === 'cita' ? 'Quién lo dijo' : 'Bajada';
}

// Textos que entran en la caja de la portada. En «Declaración» la bajada firma la frase con raya.
export function coverTexts(id, { title, excerpt, showExcerpt }) {
  const text = showExcerpt ? String(excerpt || '').trim() : '';
  if (normalizeTemplate(id) === 'cita' && text && !/^[—–-]/.test(text)) return { title, excerpt: `— ${text}` };
  return { title, excerpt: text };
}

// Placas internas del carrusel.
export const SLIDE_LEVELS = Object.freeze([
  { size: 54, line: 72 },
  { size: 50, line: 67 },
  { size: 46, line: 62 },
  { size: 42, line: 57 },
  { size: 38, line: 52 },
  { size: 35, line: 48 },
  { size: 32, line: 44 },
  { size: 29, line: 40 },
  { size: 26, line: 36 },
  { size: 23, line: 32 },
  { size: 20, line: 28 },
  { size: 18, line: 25 },
]);

export const SLIDE_PHOTO_HEIGHT = 620;
const SLIDE_TEXT_BOTTOM = 1180;

export function slideGeometry({ hasPhoto, hasHeading }) {
  const headingY = hasPhoto ? SLIDE_PHOTO_HEIGHT + 70 : 230;
  const textTop = headingY + (hasHeading ? 70 : 0);
  return {
    photoFrame: hasPhoto ? { x: 0, y: 0, width: FLYER.width, height: SLIDE_PHOTO_HEIGHT } : null,
    headingY,
    textTop,
    left: 80,
    // Sin foto, el bloque corto se centra en el alto libre en vez de quedar arriba.
    centered: !hasPhoto,
    box: { width: 920, maxHeight: SLIDE_TEXT_BOTTOM - textTop, levels: SLIDE_LEVELS, weight: 500 },
  };
}

// Desplazamiento vertical del bloque (título de placa y texto) en una placa sin foto.
export function slideShift(geometry, body) {
  if (!geometry.centered || !body) return 0;
  return Math.max(0, Math.round((geometry.box.maxHeight - body.height) / 2));
}

export const SLIDE_PHOTO_SOURCES = Object.freeze([
  ['none', 'Sin foto'],
  ['cover', 'Foto de portada'],
  ['upload', 'Otra foto'],
]);

let slideCounter = 0;

export function newSlide({ id, heading = '', text = '', photo = 'none', crop } = {}) {
  slideCounter += 1;
  return {
    id: typeof id === 'string' && id ? id : `s${Date.now().toString(36)}${slideCounter.toString(36)}`,
    heading: String(heading),
    text: String(text),
    photo: SLIDE_PHOTO_SOURCES.some(([value]) => value === photo) ? photo : 'none',
    crop: { zoom: 1, x: 0, y: 0, ...(crop && typeof crop === 'object' ? crop : {}) },
  };
}

// Placas guardadas en el navegador: se descartan valores que no correspondan.
export function normalizeSlides(saved, max = Infinity) {
  if (!Array.isArray(saved)) return [];
  return saved.filter(slide => slide && typeof slide === 'object').slice(0, max).map(slide => newSlide(slide));
}

// Lo que impide exportar el carrusel, en el orden de las placas. La portada se valida aparte.
export function carouselBlockReason(slides, hasUpload) {
  for (const [index, slide] of slides.entries()) {
    const number = index + 2;
    if (!slide.text.trim() && !slide.heading.trim()) return `La placa ${number} está vacía`;
    if (slide.photo === 'upload' && !hasUpload(slide.id)) return `Falta la foto de la placa ${number}`;
  }
  return '';
}
