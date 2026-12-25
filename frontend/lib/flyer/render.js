import { coverRect, EXCERPT_GAP, excerptFont, FLYER, FULL_FRAME, textBlockTop, titleFont } from './layout.mjs';
import { claroFrame, franjaPanelTop, normalizeTemplate, slideGeometry, slideShift, templateGeometry } from './templates.mjs';

const RED = '#e1191d';
const LIGHT_BG = '#f4f2ee';
const DARK_BG = '#0e0e0f';
const INK = '#141414';
const LOGO = { x: 655, y: 62, width: 361 };
const SITE = 'www.jujuy247.com.ar';

function skewedRect(ctx, x, y, width, height, degrees) {
  const shift = Math.tan((degrees * Math.PI) / 180) * height / 2;
  ctx.beginPath();
  ctx.moveTo(x + shift, y);
  ctx.lineTo(x + width + shift, y);
  ctx.lineTo(x + width - shift, y + height);
  ctx.lineTo(x - shift, y + height);
  ctx.closePath();
  ctx.fill();
}

function blend(ctx, operation, alpha, paint) {
  ctx.save();
  ctx.globalCompositeOperation = operation;
  ctx.globalAlpha = alpha;
  paint();
  ctx.restore();
}

function fillFrame(ctx, frame, color) {
  ctx.fillStyle = color;
  ctx.fillRect(frame.x, frame.y, frame.width, frame.height);
}

// Safari no aplica ctx.filter: los filtros se arman con modos de fusión, que funcionan en todos.
// Se dibuja en coordenadas del flyer; para una miniatura alcanza con escalar el contexto antes.
export function drawPhoto(ctx, photo, crop, filter = 'color', frame = FULL_FRAME) {
  const rect = coverRect(photo.naturalWidth, photo.naturalHeight, crop, frame);
  const drawSource = () => ctx.drawImage(photo, rect.x, rect.y, rect.width, rect.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x, frame.y, frame.width, frame.height);
  ctx.clip();
  drawSource();

  switch (filter) {
    case 'vivid':
      // La foto sobre sí misma en superposición sube contraste y saturación.
      blend(ctx, 'overlay', 0.45, drawSource);
      break;
    case 'warm':
      blend(ctx, 'soft-light', 0.4, () => fillFrame(ctx, frame, '#ff8a2a'));
      break;
    case 'cool':
      blend(ctx, 'soft-light', 0.38, () => fillFrame(ctx, frame, '#2f7bff'));
      break;
    case 'bw':
      blend(ctx, 'saturation', 1, () => fillFrame(ctx, frame, '#000'));
      break;
    case 'sepia':
      blend(ctx, 'saturation', 1, () => fillFrame(ctx, frame, '#000'));
      blend(ctx, 'color', 0.55, () => fillFrame(ctx, frame, '#a8763e'));
      break;
    default:
      break;
  }
  ctx.restore();
}

function drawTopFade(ctx, height = 300, alpha = 0.72) {
  const top = ctx.createLinearGradient(0, 0, 0, height);
  top.addColorStop(0, `rgba(0,0,0,${alpha})`);
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, FLYER.width, height);
}

// El fundido inferior sigue al texto: un título largo sobre una foto clara también se lee.
function drawBottomFade(ctx, textTop, textBottom) {
  const start = Math.max(0, textTop - 260);
  const span = FLYER.height - start;
  const bottom = ctx.createLinearGradient(0, start, 0, FLYER.height);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(Math.max(0, (textTop - start) / span), 'rgba(0,0,0,0.8)');
  bottom.addColorStop(Math.min(1, Math.max(0, (textBottom - start) / span)), 'rgba(0,0,0,0.94)');
  bottom.addColorStop(1, '#000');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, start, FLYER.width, span);
}

function drawLogo(ctx, logo, { x, y, width } = LOGO) {
  if (!logo) return;
  ctx.drawImage(logo, x, y, width, width * (logo.naturalHeight / logo.naturalWidth));
}

function drawSectionTag(ctx, label, family, y = 175) {
  const text = label.trim().toLocaleUpperCase('es-AR');
  if (!text) return;
  ctx.font = `800 22px ${family}`;
  const x = 79;
  const height = 64;
  const width = 40 + ctx.measureText(text).width + 172;

  ctx.fillStyle = RED;
  skewedRect(ctx, x + width * 0.07, y + height, width * 0.68, 18, 20);
  ctx.fillStyle = '#fff';
  skewedRect(ctx, x, y, width, height, 20);
  ctx.fillStyle = RED;
  skewedRect(ctx, x + width * 0.76 - 36, y - 15, 36, 97, 22);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + 40, y + height / 2 + 1);
}

// Título y bajada desde la base hacia arriba. Devuelve dónde empieza el bloque.
function drawTextBlock(ctx, layout, family, { left, bottom, titleColor = '#fff', excerptColor = '#e6e7e8', highlight = null }) {
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const top = textBlockTop(layout, bottom);
  let cursor = top;

  ctx.font = titleFont(layout.titleSize, family, layout.titleWeight);
  for (const line of layout.titleLines) {
    if (highlight) {
      const boxHeight = Math.round(layout.titleSize * 1.24);
      const boxTop = cursor + (layout.titleLine - boxHeight) / 2;
      ctx.fillStyle = highlight;
      ctx.fillRect(left - 20, boxTop, ctx.measureText(line).width + 40, boxHeight);
      ctx.fillStyle = titleColor;
      ctx.fillText(line, left, boxTop + boxHeight / 2 + layout.titleSize * 0.36);
    } else {
      ctx.fillStyle = titleColor;
      ctx.fillText(line, left, cursor + layout.titleSize);
    }
    cursor += layout.titleLine;
  }

  if (layout.excerptLines.length) {
    cursor += EXCERPT_GAP;
    ctx.fillStyle = excerptColor;
    ctx.font = excerptFont(layout.excerptSize, family, layout.excerptWeight);
    for (const line of layout.excerptLines) {
      ctx.fillText(line, left, cursor + layout.excerptSize);
      cursor += layout.excerptLine;
    }
  }
  return top;
}

function drawPill(ctx, label, family, color = '#fff') {
  const text = label.trim();
  if (!text) return;
  ctx.font = `500 25px ${family}`;
  const x = 79;
  const y = 1202;
  const height = 54;
  const width = ctx.measureText(text).width + 52;

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + 26, y + height / 2 + 1);
}

function drawSiteUrl(ctx, family, color = '#fff') {
  ctx.font = `500 25px ${family}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';
  ctx.fillText(SITE, FLYER.width - 64, 1292);
  ctx.textAlign = 'left';
}

// Indicador de que la portada sigue en otras placas.
function drawSwipeHint(ctx, family) {
  const text = 'Deslizá  →';
  ctx.font = `700 24px ${family}`;
  const height = 54;
  const width = ctx.measureText(text).width + 48;
  const x = FLYER.width - 64 - width;
  const y = 1202;
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + 24, y + height / 2 + 1);
}

function drawFooter(ctx, data, family, { dark }) {
  drawPill(ctx, data.pill, family, dark ? '#fff' : INK);
  if (data.swipeHint) drawSwipeHint(ctx, family);
  drawSiteUrl(ctx, family, dark ? '#fff' : INK);
}

function renderClasico(ctx, data, assets) {
  const { layout } = data;
  const { bottom, left } = templateGeometry('clasico');
  if (assets.photo) drawPhoto(ctx, assets.photo, data.crop, data.filter);
  drawTopFade(ctx);
  drawBottomFade(ctx, layout ? textBlockTop(layout, bottom) : bottom - 144, bottom);
  drawLogo(ctx, assets.logo);
  drawSectionTag(ctx, data.section, assets.family);
  if (layout) drawTextBlock(ctx, layout, assets.family, { left, bottom });
  drawFooter(ctx, data, assets.family, { dark: true });
}

function renderFranja(ctx, data, assets) {
  const { layout } = data;
  const { bottom, left } = templateGeometry('franja');
  const panelTop = franjaPanelTop(layout);
  if (assets.photo) drawPhoto(ctx, assets.photo, data.crop, data.filter, { x: 0, y: 0, width: FLYER.width, height: panelTop });
  drawTopFade(ctx, 260, 0.6);
  ctx.fillStyle = DARK_BG;
  ctx.fillRect(0, panelTop, FLYER.width, FLYER.height - panelTop);
  ctx.fillStyle = RED;
  ctx.fillRect(0, panelTop, FLYER.width, 10);
  drawLogo(ctx, assets.logo);
  drawSectionTag(ctx, data.section, assets.family, panelTop - 27);
  if (layout) drawTextBlock(ctx, layout, assets.family, { left, bottom, excerptColor: '#c9cbcd' });
  drawFooter(ctx, data, assets.family, { dark: true });
}

function drawUrgentBand(ctx, section, family) {
  const y = 178;
  const height = 78;
  const label = 'ÚLTIMO MOMENTO';
  const extra = section.trim().toLocaleUpperCase('es-AR');
  ctx.font = `800 30px ${family}`;
  const labelWidth = ctx.measureText(label).width;
  ctx.font = `500 26px ${family}`;
  const extraWidth = extra ? ctx.measureText(`  |  ${extra}`).width : 0;
  const width = 60 + 30 + labelWidth + extraWidth + 70;

  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(width, y);
  ctx.lineTo(width - 26, y + height);
  ctx.lineTo(0, y + height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(70, y + height / 2, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(70, y + height / 2, 18, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `800 30px ${family}`;
  ctx.fillText(label, 100, y + height / 2 + 1);
  if (extra) {
    ctx.font = `500 26px ${family}`;
    ctx.fillText(`  |  ${extra}`, 100 + labelWidth, y + height / 2 + 1);
  }
}

function renderUrgente(ctx, data, assets) {
  const { layout } = data;
  const { bottom, left } = templateGeometry('urgente');
  if (assets.photo) drawPhoto(ctx, assets.photo, data.crop, data.filter);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, FLYER.width, FLYER.height);
  drawTopFade(ctx);
  drawBottomFade(ctx, layout ? textBlockTop(layout, bottom) : bottom - 144, bottom);
  drawLogo(ctx, assets.logo);
  drawUrgentBand(ctx, data.section, assets.family);
  if (layout) drawTextBlock(ctx, layout, assets.family, { left, bottom, titleColor: INK, highlight: '#fff' });
  drawFooter(ctx, data, assets.family, { dark: true });
}

function renderCita(ctx, data, assets) {
  const { layout } = data;
  const { bottom, left } = templateGeometry('cita');
  if (assets.photo) drawPhoto(ctx, assets.photo, data.crop, data.filter);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, FLYER.width, FLYER.height);
  drawTopFade(ctx);
  const textTop = layout ? textBlockTop(layout, bottom) : bottom - 144;
  drawBottomFade(ctx, textTop, bottom);
  drawLogo(ctx, assets.logo);
  drawSectionTag(ctx, data.section, assets.family);

  ctx.fillStyle = RED;
  ctx.font = `800 250px ${assets.family}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText('“', left - 12, textTop + 96);
  if (layout) {
    ctx.fillRect(left - 40, textTop + 8, 8, layout.titleLines.length * layout.titleLine - 8);
    drawTextBlock(ctx, layout, assets.family, { left, bottom, excerptColor: '#ff5a5d' });
  }
  drawFooter(ctx, data, assets.family, { dark: true });
}

function renderClaro(ctx, data, assets) {
  const { layout } = data;
  const { bottom, left } = templateGeometry('claro');
  const frame = claroFrame(layout);
  ctx.fillStyle = LIGHT_BG;
  ctx.fillRect(0, 0, FLYER.width, FLYER.height);
  ctx.fillStyle = '#d9d6d0';
  ctx.fillRect(frame.x, frame.y, frame.width, frame.height);
  if (assets.photo) drawPhoto(ctx, assets.photo, data.crop, data.filter, frame);
  ctx.fillStyle = RED;
  ctx.fillRect(frame.x, frame.y + frame.height, 180, 12);

  drawLogo(ctx, assets.logoDark || assets.logo, { x: 56, y: 30, width: 290 });
  const section = data.section.trim().toLocaleUpperCase('es-AR');
  if (section) {
    ctx.font = `800 24px ${assets.family}`;
    ctx.fillStyle = RED;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    ctx.fillText(section, FLYER.width - 60, 98);
    const width = ctx.measureText(section).width;
    ctx.fillRect(FLYER.width - 60 - width, 110, Math.min(width, 80), 6);
    ctx.textAlign = 'left';
  }
  if (layout) drawTextBlock(ctx, layout, assets.family, { left, bottom, titleColor: INK, excerptColor: '#4b4b4b' });
  drawFooter(ctx, data, assets.family, { dark: false });
}

const COVER_RENDERERS = {
  clasico: renderClasico,
  franja: renderFranja,
  urgente: renderUrgente,
  cita: renderCita,
  claro: renderClaro,
};

// Portada: la vista previa y el archivo exportado son el mismo lienzo.
export function renderFlyer(ctx, data, assets) {
  const full = { section: '', pill: '', swipeHint: false, ...data };
  ctx.clearRect(0, 0, FLYER.width, FLYER.height);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, FLYER.width, FLYER.height);
  COVER_RENDERERS[normalizeTemplate(full.template)](ctx, full, assets);
}

// Recorta un texto a una línea con puntos suspensivos.
function fitOneLine(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function drawSlideFooter(ctx, { index, total, dark }, assets) {
  const color = dark ? '#b9bbbd' : '#5a5a5a';
  if (assets.isotipo) {
    const height = 58;
    ctx.drawImage(assets.isotipo, 80, 1232, height * (assets.isotipo.naturalWidth / assets.isotipo.naturalHeight), height);
  }
  ctx.font = `500 24px ${assets.family}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(SITE.replace('www.', ''), 146, 1262);
  ctx.font = `700 26px ${assets.family}`;
  ctx.fillStyle = dark ? '#fff' : INK;
  ctx.textAlign = 'right';
  ctx.fillText(`${index} / ${total}`, FLYER.width - 80, 1262);
  ctx.textAlign = 'left';
}

// Placa interna del carrusel: desarrollo de la noticia, con o sin foto.
export function renderSlide(ctx, { slide, body, index, total, theme, filter }, assets) {
  const dark = theme !== 'light';
  const hasPhoto = Boolean(assets.photo);
  const geometry = slideGeometry({ hasPhoto, hasHeading: Boolean(slide.heading?.trim()) });
  const shift = slideShift(geometry, body);

  ctx.clearRect(0, 0, FLYER.width, FLYER.height);
  ctx.fillStyle = dark ? DARK_BG : LIGHT_BG;
  ctx.fillRect(0, 0, FLYER.width, FLYER.height);

  if (hasPhoto) {
    drawPhoto(ctx, assets.photo, slide.crop, filter, geometry.photoFrame);
    ctx.fillStyle = RED;
    ctx.fillRect(0, geometry.photoFrame.height, FLYER.width, 10);
  } else {
    ctx.fillStyle = RED;
    ctx.fillRect(geometry.left, geometry.headingY - 90 + shift, 96, 10);
  }

  const heading = slide.heading?.trim().toLocaleUpperCase('es-AR');
  if (heading) {
    ctx.font = `800 30px ${assets.family}`;
    ctx.fillStyle = RED;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(fitOneLine(ctx, heading, geometry.box.width), geometry.left, geometry.headingY + shift);
  }

  if (body) {
    ctx.font = `${body.weight} ${body.size}px ${assets.family}`;
    ctx.fillStyle = dark ? '#f2f2f2' : INK;
    ctx.textBaseline = 'alphabetic';
    let cursor = geometry.textTop + shift;
    for (const line of body.lines) {
      if (line.gapBefore) cursor += body.gap;
      ctx.fillText(line.text, geometry.left, cursor + body.size);
      cursor += body.line;
    }
  }

  drawSlideFooter(ctx, { index, total, dark }, assets);
}

// Placa final del carrusel: invita a leer la nota completa.
export function renderClosing(ctx, { index, total, theme }, assets) {
  const dark = theme !== 'light';
  ctx.clearRect(0, 0, FLYER.width, FLYER.height);
  ctx.fillStyle = dark ? DARK_BG : LIGHT_BG;
  ctx.fillRect(0, 0, FLYER.width, FLYER.height);

  const logo = dark ? assets.logo : assets.logoDark || assets.logo;
  if (logo) {
    const width = 640;
    const height = width * (logo.naturalHeight / logo.naturalWidth);
    ctx.drawImage(logo, (FLYER.width - width) / 2, 330 - height / 2, width, height);
  }
  ctx.fillStyle = RED;
  ctx.fillRect(FLYER.width / 2 - 60, 520, 120, 10);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dark ? '#fff' : INK;
  ctx.font = `500 44px ${assets.family}`;
  ctx.fillText('Leé la nota completa en', FLYER.width / 2, 690);
  ctx.fillStyle = RED;
  ctx.font = `800 56px ${assets.family}`;
  ctx.fillText(SITE, FLYER.width / 2, 770);
  ctx.fillStyle = dark ? '#b9bbbd' : '#5a5a5a';
  ctx.font = `400 32px ${assets.family}`;
  ctx.fillText('Seguinos para más noticias de Jujuy', FLYER.width / 2, 880);
  ctx.textAlign = 'left';

  drawSlideFooter(ctx, { index, total, dark }, assets);
}
