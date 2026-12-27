// Geometría del flyer. Sin dependencias del navegador: se prueba con node --test.

export const FLYER = Object.freeze({ width: 1080, height: 1350 });
export const FULL_FRAME = Object.freeze({ x: 0, y: 0, width: FLYER.width, height: FLYER.height });
export const LABEL_MAX = 40;
export const MAX_SLIDES = 20;

// Base del bloque de texto y techo hasta donde puede crecer en el diseño clásico.
export const TEXT_BOTTOM = 1110;
const TEXT_TOP = 290;

// Escalones de tamaño, del diseño de referencia hacia abajo. Los tres primeros prefieren pocas
// líneas de título; desde ahí el texto sólo se achica lo necesario para entrar en el alto disponible.
export const LEVELS = Object.freeze([
  { size: 60, line: 72, maxLines: 3, excerpt: 30, excerptLine: 40 },
  { size: 52, line: 62, maxLines: 4, excerpt: 30, excerptLine: 40 },
  { size: 44, line: 53, maxLines: 4, excerpt: 30, excerptLine: 40 },
  { size: 40, line: 48, maxLines: Infinity, excerpt: 28, excerptLine: 37 },
  { size: 36, line: 43, maxLines: Infinity, excerpt: 26, excerptLine: 35 },
  { size: 32, line: 39, maxLines: Infinity, excerpt: 24, excerptLine: 32 },
  { size: 28, line: 34, maxLines: Infinity, excerpt: 22, excerptLine: 29 },
  { size: 24, line: 29, maxLines: Infinity, excerpt: 20, excerptLine: 27 },
  { size: 21, line: 26, maxLines: Infinity, excerpt: 18, excerptLine: 24 },
  { size: 18, line: 22, maxLines: Infinity, excerpt: 16, excerptLine: 21 },
]);
export const EXCERPT_GAP = 18;

// Caja donde entra el texto: ancho, alto máximo, escalones y pesos de letra.
export const CLASSIC_BOX = Object.freeze({
  width: 880,
  maxHeight: TEXT_BOTTOM - TEXT_TOP,
  levels: LEVELS,
  titleWeight: 600,
  excerptWeight: 400,
});

export function titleFont(size, family, weight = 600) {
  return `${weight} ${size}px ${family}`;
}

export function excerptFont(size, family, weight = 400) {
  return `${weight} ${size}px ${family}`;
}

// Parte una palabra más ancha que la línea en trozos que sí entran.
function splitWord(word, maxWidth, measure) {
  const pieces = [];
  let current = '';
  for (const char of word) {
    if (current && measure(current + char) > maxWidth) {
      pieces.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

export function wrapText(text, maxWidth, measure, { breakWords = true } = {}) {
  const lines = [];
  let current = '';
  for (const word of String(text).trim().split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || measure(candidate) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
    if (breakWords && measure(current) > maxWidth) {
      const pieces = splitWord(current, maxWidth, measure);
      current = pieces.pop();
      lines.push(...pieces);
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Busca el ancho más angosto que mantiene las líneas: evita una palabra sola al final.
function balanceLines(text, lineCount, maxWidth, measure) {
  const options = { breakWords: false };
  let best = wrapText(text, maxWidth, measure, options);
  if (lineCount < 2 || best.length !== lineCount) return best;
  for (let width = maxWidth - 16; width > 0; width -= 16) {
    const candidate = wrapText(text, width, measure, options);
    if (candidate.length !== lineCount || candidate.some(line => measure(line) > width)) break;
    best = candidate;
  }
  return best;
}

function blockHeight(titleLines, excerptLines, level) {
  const excerptHeight = excerptLines.length ? excerptLines.length * level.excerptLine + EXCERPT_GAP : 0;
  return titleLines.length * level.line + excerptHeight;
}

function measureLevel(level, title, excerpt, measure, family, box, breakWords) {
  const titleMeasure = text => measure(text, titleFont(level.size, family, box.titleWeight));
  const excerptMeasure = text => measure(text, excerptFont(level.excerpt, family, box.excerptWeight));
  const titleLines = wrapText(title, box.width, titleMeasure, { breakWords });
  const excerptLines = excerpt ? wrapText(excerpt, box.width, excerptMeasure, { breakWords }) : [];
  const fitsWidth = [...titleLines.map(titleMeasure), ...excerptLines.map(excerptMeasure)]
    .every(width => width <= box.width);
  return { titleLines, excerptLines, titleMeasure, fitsWidth };
}

// `measure(texto, fuente)` devuelve el ancho en px: el navegador pasa measureText del lienzo.
// No hay tope de caracteres ni de líneas: el texto baja de tamaño hasta entrar en la caja.
export function layoutText({ title, excerpt }, measure, family = 'sans-serif', box = CLASSIC_BOX) {
  const cleanTitle = String(title || '').trim();
  const cleanExcerpt = String(excerpt || '').trim();
  const { levels } = box;

  let chosen = null;
  let result = null;
  for (const level of levels) {
    const attempt = measureLevel(level, cleanTitle, cleanExcerpt, measure, family, box, false);
    if (!attempt.fitsWidth || attempt.titleLines.length > level.maxLines) continue;
    if (blockHeight(attempt.titleLines, attempt.excerptLines, level) > box.maxHeight) continue;
    chosen = level;
    result = attempt;
    break;
  }

  // Ningún escalón alcanza: al tamaño mínimo y cortando palabras que no entran en una línea.
  if (!chosen) {
    for (const level of levels) {
      const attempt = measureLevel(level, cleanTitle, cleanExcerpt, measure, family, box, true);
      chosen = level;
      result = attempt;
      if (blockHeight(attempt.titleLines, attempt.excerptLines, level) <= box.maxHeight) break;
    }
  }

  let titleLines = result.titleLines;
  const widestLine = Math.max(0, ...titleLines.map(result.titleMeasure));
  const balanced = balanceLines(cleanTitle, titleLines.length, widestLine, result.titleMeasure);
  if (balanced.length === titleLines.length && balanced.every(line => result.titleMeasure(line) <= box.width)) {
    titleLines = balanced;
  }

  return {
    titleSize: chosen.size,
    titleLine: chosen.line,
    titleWeight: box.titleWeight,
    titleLines,
    excerptSize: chosen.excerpt,
    excerptLine: chosen.excerptLine,
    excerptWeight: box.excerptWeight,
    excerptLines: result.excerptLines,
    // Sólo con textos enormes, que ni al tamaño mínimo entran: avisa, pero no impide exportar.
    textOverflow: blockHeight(titleLines, result.excerptLines, chosen) > box.maxHeight,
  };
}

export function textBlockHeight(layout) {
  const excerptHeight = layout.excerptLines.length ? layout.excerptLines.length * layout.excerptLine + EXCERPT_GAP : 0;
  return layout.titleLines.length * layout.titleLine + excerptHeight;
}

export function textBlockTop(layout, bottom = TEXT_BOTTOM) {
  return bottom - textBlockHeight(layout);
}

// Texto corrido de una placa del carrusel: respeta los párrafos y se achica hasta entrar.
export function layoutParagraphs(text, measure, family, box) {
  const paragraphs = String(text || '').split(/\n+/).map(part => part.trim()).filter(Boolean);
  const build = (level, breakWords) => {
    const font = `${box.weight} ${level.size}px ${family}`;
    const lineMeasure = line => measure(line, font);
    const lines = [];
    paragraphs.forEach((paragraph, index) => {
      wrapText(paragraph, box.width, lineMeasure, { breakWords }).forEach((line, lineIndex) => {
        lines.push({ text: line, gapBefore: index > 0 && lineIndex === 0 });
      });
    });
    const gap = Math.round(level.line * 0.55);
    const height = lines.length * level.line + lines.filter(line => line.gapBefore).length * gap;
    const fitsWidth = lines.every(line => lineMeasure(line.text) <= box.width);
    return { size: level.size, line: level.line, gap, weight: box.weight, lines, height, fitsWidth };
  };

  for (const level of box.levels) {
    const attempt = build(level, false);
    if (attempt.fitsWidth && attempt.height <= box.maxHeight) return { ...attempt, overflow: false };
  }
  for (const level of box.levels) {
    const attempt = build(level, true);
    if (attempt.height <= box.maxHeight || level === box.levels.at(-1)) {
      return { ...attempt, overflow: attempt.height > box.maxHeight };
    }
  }
  return { ...build(box.levels.at(-1), true), overflow: true };
}

// La foto cubre el marco con zoom 1. x e y son el desplazamiento en px del flyer.
export function coverRect(imageWidth, imageHeight, { zoom = 1, x = 0, y = 0 } = {}, frame = FULL_FRAME) {
  const scale = Math.max(frame.width / imageWidth, frame.height / imageHeight) * Math.max(zoom, 1);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  const { x: cx, y: cy } = clampOffset(width, height, x, y, frame);
  return {
    x: frame.x + (frame.width - width) / 2 + cx,
    y: frame.y + (frame.height - height) / 2 + cy,
    width,
    height,
    offsetX: cx,
    offsetY: cy,
    sourcePixelsPerOutput: imageWidth / width,
  };
}

function clampOffset(width, height, x, y, frame) {
  const maxX = Math.max(0, (width - frame.width) / 2);
  const maxY = Math.max(0, (height - frame.height) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

export function isLowResolution(rect) {
  // Hasta 1,8× de ampliación se ve bien en redes; más abajo el desenfoque se nota.
  return rect.sourcePixelsPerOutput < 0.55;
}

export function exportBlockReason({ hasContent, hasPhoto, title }) {
  if (!hasContent) return 'Elegí una noticia o creá un flyer libre';
  if (!title?.trim()) return 'Falta el título para exportar';
  if (!hasPhoto) return 'Falta una foto para exportar';
  return '';
}

// El nombre sale del slug de la noticia o, en un flyer libre, del título.
export function flyerFileName(slug, extension, suffix = '4x5') {
  let safe = String(slug || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (safe.length > 60) {
    // Corta en el último guion para no dejar media palabra al final.
    const cut = safe.slice(0, 61);
    safe = cut.includes('-') ? cut.slice(0, cut.lastIndexOf('-')) : cut.slice(0, 60);
  }
  return `jujuy247-${safe || 'flyer'}-${suffix}.${extension}`;
}
