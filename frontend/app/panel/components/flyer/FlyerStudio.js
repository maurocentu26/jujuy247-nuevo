'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ThemeToggle from '../ThemeToggle';
import { coverFileId } from '../../../../lib/panel-views.mjs';
import {
  coverRect,
  exportBlockReason,
  FLYER,
  flyerFileName,
  isLowResolution,
  LABEL_MAX,
  layoutParagraphs,
  layoutText,
  MAX_SLIDES,
} from '../../../../lib/flyer/layout.mjs';
import {
  carouselBlockReason,
  coverPhotoFrame,
  coverTexts,
  DEFAULT_TEMPLATE,
  excerptLabel,
  newSlide,
  normalizeSlides,
  normalizeTemplate,
  slideGeometry,
  templateTheme,
  textBox,
  TEMPLATES,
} from '../../../../lib/flyer/templates.mjs';
import { markdownToSlides } from '../../../../lib/flyer/carousel.mjs';
import { createZip } from '../../../../lib/flyer/zip.mjs';
import { renderClosing, renderFlyer, renderSlide } from '../../../../lib/flyer/render.js';
import { DEFAULT_FILTER, normalizeFilter } from '../../../../lib/flyer/filters.mjs';
import FilterPicker from './FilterPicker';
import PublishDialog from './PublishDialog';
import SlideEditor from './SlideEditor';
import SlideStrip from './SlideStrip';
import TemplatePicker from './TemplatePicker';

const FONT_WEIGHTS = [400, 500, 600, 700, 800];
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const NUDGE = 20;
const ACCEPT = 'image/jpeg,image/png,image/webp';
const STATUS_TABS = [['all', 'Todas'], ['published', 'Publicadas'], ['draft', 'Borradores']];
const MOBILE_TABS = [['diseno', 'Diseño'], ['texto', 'Texto'], ['foto', 'Foto'], ['etiquetas', 'Etiquetas']];
const RESET_CROP = { zoom: 1, x: 0, y: 0 };

// Flyer sin noticia detrás: mismos controles, textos en blanco y foto subida a mano.
export const FREE_FLYER = Object.freeze({ id: 'libre', free: true, title: '', excerpt: '', slug: '', category: null, cover_image: null });

function draftKey(id) {
  return `flyer-draft:v1:${id}`;
}

function defaultsFor(article) {
  const section = (article.category?.name || '').trim();
  return {
    title: article.title || '',
    section,
    pill: section,
    excerpt: article.excerpt || '',
    showExcerpt: Boolean(article.free),
    filter: DEFAULT_FILTER,
    crop: { ...RESET_CROP },
    template: DEFAULT_TEMPLATE,
    carousel: false,
    slides: [],
    closing: true,
  };
}

function readDraft(article) {
  const base = defaultsFor(article);
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey(article.id)) || 'null');
    if (!saved) return base;
    const { gray, ...rest } = saved;
    return {
      ...base,
      ...rest,
      filter: normalizeFilter(saved.filter),
      crop: { ...base.crop, ...saved.crop },
      template: normalizeTemplate(saved.template),
      carousel: Boolean(saved.carousel),
      slides: normalizeSlides(saved.slides, MAX_SLIDES - 1),
      closing: saved.closing !== false,
    };
  } catch {
    return base;
  }
}

function writeDraft(id, fields) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify(fields));
  } catch {
    // Sin almacenamiento los ajustes duran mientras la página esté abierta.
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = src;
  });
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('blob'))), type, quality);
  });
}

function statusText(status) {
  return status === 'published' ? 'Publicada' : status === 'draft' ? 'Borrador' : 'Archivada';
}

function uploadProblem(file) {
  if (!ACCEPT.split(',').includes(file.type)) return 'Elegí una imagen JPG, PNG o WebP';
  if (file.size > MAX_UPLOAD_BYTES) return 'La imagen no debe superar los 15 MB';
  return '';
}

export default function FlyerStudio({ initialId, startFree = false, family }) {
  const canvasRef = useRef(null);
  const dragRef = useRef(null);
  const measureCtxRef = useRef(null);
  const noteTimerRef = useRef(null);
  const uploadUrlRef = useRef(null);
  const slideUrlsRef = useRef({});

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [results, setResults] = useState([]);
  const [resultsState, setResultsState] = useState('loading');
  const [pickerOpen, setPickerOpen] = useState(!initialId && !startFree);
  const [mobileTab, setMobileTab] = useState('texto');

  const [article, setArticle] = useState(null);
  const [articleState, setArticleState] = useState(initialId ? 'loading' : 'empty');
  const [fields, setFields] = useState(null);
  const [active, setActive] = useState(0);
  const [building, setBuilding] = useState(false);

  const [uploadUrl, setUploadUrl] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [photoState, setPhotoState] = useState('none');
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const [slideImages, setSlideImages] = useState({});
  const [brand, setBrand] = useState({});
  const [fontsReady, setFontsReady] = useState(false);

  const [format, setFormat] = useState('PNG');
  const [webpSupported, setWebpSupported] = useState(true);
  const [copySupported, setCopySupported] = useState(true);
  const [guides, setGuides] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState(null);

  // Lo que depende del navegador se detecta una sola vez al montar.
  useEffect(() => {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    setWebpSupported(probe.toDataURL('image/webp').startsWith('data:image/webp'));
    setCopySupported(Boolean(navigator.clipboard?.write && window.ClipboardItem));
    measureCtxRef.current = probe.getContext('2d');

    const optional = src => loadImage(src).catch(() => null);
    Promise.all([
      optional('/logo3-white.png'),
      optional('/logo3.png'),
      optional('/isotipo-white.png'),
      optional('/isotipo.png'),
    ]).then(([logo, logoDark, isotipo, isotipoDark]) => setBrand({ logo, logoDark, isotipo, isotipoDark }));
    Promise.all(FONT_WEIGHTS.map(weight => document.fonts.load(`${weight} 40px ${family}`)))
      .catch(() => {})
      .then(() => setFontsReady(true));

    const slideUrls = slideUrlsRef.current;
    return () => {
      clearTimeout(noteTimerRef.current);
      if (uploadUrlRef.current) URL.revokeObjectURL(uploadUrlRef.current);
      Object.values(slideUrls).forEach(url => URL.revokeObjectURL(url));
    };
  }, [family]);

  const clearUpload = useCallback(() => {
    if (uploadUrlRef.current) URL.revokeObjectURL(uploadUrlRef.current);
    uploadUrlRef.current = null;
    setUploadUrl(null);
  }, []);

  const clearSlideUploads = useCallback(() => {
    Object.values(slideUrlsRef.current).forEach(url => URL.revokeObjectURL(url));
    slideUrlsRef.current = {};
    setSlideImages({});
  }, []);

  const selectArticle = useCallback(next => {
    clearUpload();
    clearSlideUploads();
    setArticle(next);
    setFields(readDraft(next));
    setActive(0);
    setArticleState('ready');
    setNote(null);
    setPickerOpen(false);
  }, [clearUpload, clearSlideUploads]);

  // Noticia que viene en la URL, o flyer libre con ?libre.
  useEffect(() => {
    if (startFree && !initialId) {
      selectArticle(FREE_FLYER);
      return undefined;
    }
    if (!initialId) return undefined;
    let active = true;
    fetch(`/api/panel/articles/${initialId}`, { cache: 'no-store' })
      .then(async res => {
        const json = await res.json();
        if (!res.ok || !json.data) throw new Error();
        if (active) selectArticle(json.data);
      })
      .catch(() => {
        if (!active) return;
        setArticleState('missing');
        setPickerOpen(true);
      });
    return () => { active = false; };
  }, [initialId, startFree, selectArticle]);

  // Buscador.
  useEffect(() => {
    let active = true;
    setResultsState('loading');
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ limit: '30' });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (query.trim()) params.set('search', query.trim());
      try {
        const res = await fetch(`/api/panel/articles?${params}`, { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) throw new Error();
        if (active) {
          setResults(Array.isArray(json.data) ? json.data : []);
          setResultsState('ready');
        }
      } catch {
        if (active) {
          setResults([]);
          setResultsState('error');
        }
      }
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [query, statusFilter]);

  // Foto de portada: la subida a mano tiene prioridad sobre la de la noticia.
  const articleCover = coverFileId(article?.cover_image);
  const photoSrc = uploadUrl || (articleCover ? `/api/panel/flyer-image?id=${articleCover}` : null);
  useEffect(() => {
    if (!photoSrc) {
      setPhoto(null);
      setPhotoState('none');
      return undefined;
    }
    let active = true;
    setPhoto(null);
    setPhotoState('loading');
    loadImage(photoSrc)
      .then(image => {
        if (!active) return;
        setPhoto(image);
        setPhotoState('ready');
      })
      .catch(() => { if (active) setPhotoState('error'); });
    return () => { active = false; };
  }, [photoSrc, photoAttempt]);

  useEffect(() => {
    if (article && fields) writeDraft(article.id, fields);
  }, [article, fields]);

  const measure = useCallback((text, font) => {
    const ctx = measureCtxRef.current;
    ctx.font = font;
    return ctx.measureText(text).width;
  }, []);
  const canMeasure = Boolean(fields && fontsReady && measureCtxRef.current);

  // Una diagramación por diseño: la elegida para el lienzo y el resto para las miniaturas.
  // Depende sólo de los textos: mover la foto no vuelve a medir.
  const coverTitle = fields?.title;
  const coverExcerpt = fields?.excerpt;
  const coverShowExcerpt = fields?.showExcerpt;
  const templateLayouts = useMemo(() => {
    if (!canMeasure) return null;
    const texts = { title: coverTitle, excerpt: coverExcerpt, showExcerpt: coverShowExcerpt };
    return Object.fromEntries(TEMPLATES.map(({ id }) => [
      id,
      layoutText(coverTexts(id, texts), measure, family, textBox(id)),
    ]));
  }, [canMeasure, coverTitle, coverExcerpt, coverShowExcerpt, measure, family]);

  const template = normalizeTemplate(fields?.template);
  const layout = templateLayouts?.[template] || null;
  const theme = templateTheme(template);

  const slideImage = useCallback(slide => {
    if (slide.photo === 'cover') return photo;
    if (slide.photo === 'upload') return slideImages[slide.id] || null;
    return null;
  }, [photo, slideImages]);

  const carouselOn = Boolean(fields?.carousel);
  const slides = fields?.slides;
  const closingOn = Boolean(fields?.closing);
  const items = useMemo(() => {
    if (!carouselOn) return [{ kind: 'cover' }];
    const list = [{ kind: 'cover' }, ...slides.map(slide => ({ kind: 'slide', slide }))];
    if (closingOn) list.push({ kind: 'closing' });
    return list;
  }, [carouselOn, slides, closingOn]);

  const slideLayouts = useMemo(() => {
    if (!canMeasure || !carouselOn) return {};
    return Object.fromEntries(slides.map(slide => {
      const geometry = slideGeometry({ hasPhoto: Boolean(slideImage(slide)), hasHeading: Boolean(slide.heading.trim()) });
      return [slide.id, { geometry, body: layoutParagraphs(slide.text, measure, family, geometry.box) }];
    }));
  }, [canMeasure, carouselOn, slides, slideImage, measure, family]);

  const activeIndex = Math.min(active, items.length - 1);
  const activeItem = items[activeIndex];

  const paintItem = useCallback((ctx, index, templateId = template) => {
    const item = items[index];
    if (!item || !fields) return;
    const total = items.length;
    if (item.kind === 'cover') {
      renderFlyer(ctx, {
        template: templateId,
        section: fields.section,
        pill: fields.pill,
        filter: fields.filter,
        crop: fields.crop,
        layout: templateLayouts?.[templateId] || null,
        swipeHint: fields.carousel && total > 1,
      }, { photo, logo: brand.logo, logoDark: brand.logoDark, family });
    } else if (item.kind === 'slide') {
      const image = slideImage(item.slide);
      renderSlide(ctx, {
        slide: item.slide,
        body: slideLayouts[item.slide.id]?.body || null,
        index: index + 1,
        total,
        theme,
        filter: fields.filter,
      }, { photo: image, isotipo: theme === 'light' ? brand.isotipoDark : brand.isotipo, family });
    } else {
      renderClosing(ctx, { index: index + 1, total, theme }, {
        logo: brand.logo,
        logoDark: brand.logoDark,
        isotipo: theme === 'light' ? brand.isotipoDark : brand.isotipo,
        family,
      });
    }
  }, [items, fields, template, templateLayouts, photo, brand, family, slideImage, slideLayouts, theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fields || !fontsReady) return undefined;
    const frame = requestAnimationFrame(() => paintItem(canvas.getContext('2d'), activeIndex));
    return () => cancelAnimationFrame(frame);
  }, [paintItem, activeIndex, fields, fontsReady]);

  // Foto, marco y encuadre de la placa que se está editando.
  const activeSlide = activeItem?.kind === 'slide' ? activeItem.slide : null;
  const activeImage = activeItem?.kind === 'cover' ? (photoState === 'ready' ? photo : null) : activeSlide ? slideImage(activeSlide) : null;
  const activeFrame = activeItem?.kind === 'cover'
    ? coverPhotoFrame(template, layout)
    : activeSlide ? slideLayouts[activeSlide.id]?.geometry.photoFrame || null : null;
  const activeCrop = activeItem?.kind === 'cover' ? fields?.crop : activeSlide?.crop;

  const rect = activeImage && activeFrame && activeCrop
    ? coverRect(activeImage.naturalWidth, activeImage.naturalHeight, activeCrop, activeFrame)
    : null;
  const lowResolution = rect ? isLowResolution(rect) : false;

  const isFree = Boolean(article?.free);
  const coverReason = exportBlockReason({
    hasContent: Boolean(article && fields),
    hasPhoto: photoState === 'ready',
    title: fields?.title,
  });
  const slidesReason = fields?.carousel ? carouselBlockReason(fields.slides, id => Boolean(slideImages[id])) : '';
  const blockReason = coverReason || slidesReason;
  const canExport = !blockReason && Boolean(layout) && !busy && photoState === 'ready';
  const maxInnerSlides = MAX_SLIDES - 1 - (fields?.closing ? 1 : 0);
  const textOverflow = activeItem?.kind === 'cover'
    ? layout?.textOverflow
    : activeSlide ? slideLayouts[activeSlide.id]?.body.overflow : false;

  function update(patch) {
    setFields(prev => ({ ...prev, ...patch }));
    setNote(null);
  }

  function updateSlide(id, patch) {
    setFields(prev => ({ ...prev, slides: prev.slides.map(slide => (slide.id === id ? { ...slide, ...patch } : slide)) }));
    setNote(null);
  }

  function updateCrop(patch) {
    if (!activeCrop) return;
    const crop = { ...activeCrop, ...patch };
    let next = crop;
    if (activeImage && activeFrame) {
      const clamped = coverRect(activeImage.naturalWidth, activeImage.naturalHeight, crop, activeFrame);
      next = { zoom: crop.zoom, x: clamped.offsetX, y: clamped.offsetY };
    }
    if (activeItem.kind === 'cover') update({ crop: next });
    else if (activeSlide) updateSlide(activeSlide.id, { crop: next });
  }

  function showNote(text, kind = 'ok') {
    setNote({ text, kind });
    clearTimeout(noteTimerRef.current);
    noteTimerRef.current = setTimeout(() => setNote(null), 6000);
  }

  function handleUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) {
      showNote(problem, 'warn');
      return;
    }
    clearUpload();
    const url = URL.createObjectURL(file);
    uploadUrlRef.current = url;
    setUploadUrl(url);
    update({ crop: { ...RESET_CROP } });
  }

  async function handleSlideUpload(slideId, event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) {
      showNote(problem, 'warn');
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      if (slideUrlsRef.current[slideId]) URL.revokeObjectURL(slideUrlsRef.current[slideId]);
      slideUrlsRef.current[slideId] = url;
      setSlideImages(prev => ({ ...prev, [slideId]: image }));
      updateSlide(slideId, { photo: 'upload', crop: { ...RESET_CROP } });
    } catch {
      URL.revokeObjectURL(url);
      showNote('No se pudo abrir la imagen', 'warn');
    }
  }

  function addSlide() {
    if (fields.slides.length >= maxInnerSlides) return;
    const slide = newSlide();
    setFields(prev => ({ ...prev, carousel: true, slides: [...prev.slides, slide] }));
    setActive(fields.slides.length + 1);
    setMobileTab('texto');
  }

  function removeSlide(id) {
    const index = fields.slides.findIndex(slide => slide.id === id);
    if (slideUrlsRef.current[id]) {
      URL.revokeObjectURL(slideUrlsRef.current[id]);
      delete slideUrlsRef.current[id];
      setSlideImages(prev => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
    setFields(prev => ({ ...prev, slides: prev.slides.filter(slide => slide.id !== id) }));
    setActive(Math.max(0, index));
  }

  function moveSlide(id, direction) {
    const index = fields.slides.findIndex(slide => slide.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= fields.slides.length) return;
    const slides = [...fields.slides];
    [slides[index], slides[target]] = [slides[target], slides[index]];
    update({ slides });
    setActive(target + 1);
  }

  async function buildFromArticle({ replace = true } = {}) {
    if (!article || isFree) return;
    const hasContent = fields.slides.some(slide => slide.text.trim() || slide.heading.trim());
    if (replace && hasContent && !window.confirm('Las placas actuales se reemplazan por el desarrollo de la nota. ¿Seguir?')) return;
    setBuilding(true);
    try {
      let content = article.content;
      if (content === undefined) {
        const res = await fetch(`/api/panel/articles/${article.id}`, { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok || !json.data) throw new Error();
        content = json.data.content || '';
        setArticle(prev => (prev?.id === article.id ? { ...prev, content } : prev));
      }
      const { slides, truncated } = markdownToSlides(content, { maxSlides: Math.min(8, maxInnerSlides) });
      if (!slides.length) {
        showNote('La nota no tiene desarrollo para armar placas. Sumalas a mano.', 'warn');
        if (!fields.slides.length) addSlide();
        return;
      }
      clearSlideUploads();
      setFields(prev => ({ ...prev, carousel: true, slides: slides.map(slide => newSlide(slide)) }));
      setActive(1);
      showNote(truncated
        ? `Se armaron ${slides.length} placas. El resto de la nota quedó afuera: podés sumar más.`
        : `Se armaron ${slides.length} placas con el desarrollo de la nota`);
    } catch {
      showNote('No se pudo leer el desarrollo de la nota', 'warn');
    } finally {
      setBuilding(false);
    }
  }

  function setCarousel(enabled) {
    if (!enabled) {
      update({ carousel: false });
      setActive(0);
      return;
    }
    update({ carousel: true });
    if (fields.slides.length) return;
    if (article && !isFree) buildFromArticle({ replace: false });
    else addSlide();
  }

  function fileBase() {
    return isFree ? fields.title : article.slug;
  }

  // Todas las placas, en orden, dibujadas fuera de pantalla.
  async function renderAll(type) {
    const canvas = document.createElement('canvas');
    canvas.width = FLYER.width;
    canvas.height = FLYER.height;
    const ctx = canvas.getContext('2d');
    const blobs = [];
    for (let index = 0; index < items.length; index += 1) {
      paintItem(ctx, index);
      blobs.push(await canvasBlob(canvas, type, 0.92));
    }
    return blobs;
  }

  async function handleDownload() {
    if (!canExport) return;
    setBusy('download');
    try {
      const wantsWebp = format === 'WebP' && webpSupported;
      const type = wantsWebp ? 'image/webp' : 'image/png';
      if (fields.carousel && items.length > 1) {
        const files = [];
        let extension = 'png';
        for (const [index, blob] of (await renderAll(type)).entries()) {
          extension = blob.type === 'image/webp' ? 'webp' : 'png';
          files.push({ name: `${String(index + 1).padStart(2, '0')}.${extension}`, data: new Uint8Array(await blob.arrayBuffer()) });
        }
        const zip = new Blob([createZip(files)], { type: 'application/zip' });
        downloadBlob(zip, flyerFileName(fileBase(), 'zip', 'carrusel'));
        showNote(`Carrusel de ${files.length} placas descargado en ${extension === 'webp' ? 'WebP' : 'PNG'}`);
      } else {
        const blob = await canvasBlob(canvasRef.current, type, 0.92);
        const extension = blob.type === 'image/webp' ? 'webp' : 'png';
        downloadBlob(blob, flyerFileName(fileBase(), extension));
        showNote(`Flyer descargado en ${extension === 'webp' ? 'WebP' : 'PNG'}`);
      }
    } catch {
      showNote('No se pudo generar la imagen. Volvé a intentar.', 'warn');
    } finally {
      setBusy('');
    }
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function handleCopy() {
    if (!canExport) return;
    if (!copySupported) {
      showNote('Este navegador no permite copiar imágenes. Usá Descargar.', 'warn');
      return;
    }
    setBusy('copy');
    try {
      // Safari exige crear el ClipboardItem durante el clic, con la imagen como promesa.
      await navigator.clipboard.write([
        new window.ClipboardItem({ 'image/png': canvasBlob(canvasRef.current, 'image/png') }),
      ]);
      showNote(fields.carousel ? `Placa ${activeIndex + 1} copiada como PNG` : 'Imagen copiada como PNG');
    } catch {
      showNote('No se pudo copiar la imagen. Usá Descargar.', 'warn');
    } finally {
      setBusy('');
    }
  }

  function dragStart(event) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const scale = FLYER.width / event.currentTarget.getBoundingClientRect().width;
    dragRef.current = { x: event.clientX, y: event.clientY, cropX: activeCrop.x, cropY: activeCrop.y, scale };
    setDragging(true);
  }

  function dragMove(event) {
    const drag = dragRef.current;
    if (!drag) return;
    updateCrop({
      x: drag.cropX + (event.clientX - drag.x) * drag.scale,
      y: drag.cropY + (event.clientY - drag.y) * drag.scale,
    });
  }

  function dragEnd() {
    dragRef.current = null;
    setDragging(false);
  }

  function handleCropKey(event) {
    const delta = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }[event.key];
    if (!delta) return;
    event.preventDefault();
    updateCrop({ x: activeCrop.x + delta[0], y: activeCrop.y + delta[1] });
  }

  function resetFlyer() {
    clearUpload();
    clearSlideUploads();
    setFields(defaultsFor(article));
    setActive(0);
    setNote(null);
  }

  const titleEdited = article && !isFree && fields && fields.title !== article.title;
  const noteToShow = note || (article && blockReason ? { text: blockReason, kind: 'warn' } : null);
  const isCarousel = Boolean(fields?.carousel);
  const downloadLabel = isCarousel && items.length > 1 ? `Descargar carrusel (${items.length})` : `Descargar ${format}`;
  const slideNeedsUpload = activeSlide?.photo === 'upload' && !slideImages[activeSlide.id];

  return (
    <>
      <header className="studio-topbar">
        <h1>Estudio de flyers</h1>
        <button type="button" className="btn-secondary studio-picker-toggle" aria-expanded={pickerOpen} onClick={() => setPickerOpen(open => !open)}>
          {article && !isFree ? 'Cambiar noticia' : 'Elegir noticia'}
        </button>
        <p className={`studio-note ${noteToShow?.kind === 'ok' ? 'is-ok' : 'is-warn'}`} role="status">{noteToShow?.text || ''}</p>
        <div className="studio-actions">
          <ThemeToggle />
          <div className="studio-format" role="group" aria-label="Formato de archivo">
            <button type="button" aria-pressed={format === 'PNG'} onClick={() => setFormat('PNG')}>PNG</button>
            <button
              type="button"
              aria-pressed={format === 'WebP'}
              disabled={!webpSupported}
              title={webpSupported ? undefined : 'Este navegador no genera WebP'}
              onClick={() => setFormat('WebP')}
            >
              WebP
            </button>
          </div>
          <button type="button" className="btn-secondary" disabled={!canExport} onClick={handleCopy}>
            {busy === 'copy' ? 'Copiando…' : isCarousel ? 'Copiar placa' : 'Copiar imagen'}
          </button>
          {article && !isFree && (
            <button
              type="button"
              className="btn-secondary"
              disabled={!canExport || article.status !== 'published'}
              title={article.status === 'published' ? undefined : 'Primero publicá la noticia en el diario'}
              onClick={() => setPublishing(true)}
            >
              Publicar en redes
            </button>
          )}
          <button type="button" className="btn-primary" disabled={!canExport} onClick={handleDownload}>
            {busy === 'download' ? 'Generando…' : downloadLabel}
          </button>
        </div>
      </header>

      <div className="studio-layout">
        <section className={`studio-picker ${pickerOpen ? 'is-open' : ''}`} aria-label="Elegir noticia o flyer libre">
          <button type="button" className="studio-result studio-free" aria-pressed={isFree} onClick={() => selectArticle(FREE_FLYER)}>
            <strong>Flyer libre</strong>
            <span>Sin noticia asociada: escribís el texto y subís la foto</span>
          </button>
          <label className="studio-field">
            <span>Noticia</span>
            <input type="search" placeholder="Buscar por título o bajada" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <div className="studio-status-tabs" role="group" aria-label="Filtrar por estado">
            {STATUS_TABS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={statusFilter === id} onClick={() => setStatusFilter(id)}>{label}</button>
            ))}
          </div>
          <div className="studio-results" aria-busy={resultsState === 'loading'}>
            {resultsState === 'error' && <p className="studio-empty" role="alert">No se pudieron cargar las noticias.</p>}
            {resultsState === 'ready' && results.length === 0 && <p className="studio-empty">Ninguna noticia coincide.</p>}
            {results.map(item => (
              <button key={item.id} type="button" className="studio-result" aria-pressed={article?.id === item.id} onClick={() => selectArticle(item)}>
                <strong>{item.title}</strong>
                <span>
                  {statusText(item.status)}
                  {item.category?.name ? ` · ${item.category.name}` : ''}
                  {coverFileId(item.cover_image) ? '' : ' · Sin foto'}
                </span>
              </button>
            ))}
          </div>
        </section>

        <main className="studio-stage">
          <div className="studio-canvas-wrap">
            <canvas
              ref={canvasRef}
              width={FLYER.width}
              height={FLYER.height}
              role="img"
              aria-label={fields ? `Vista previa: ${activeItem?.kind === 'cover' ? fields.title : `placa ${activeIndex + 1}`}` : 'Vista previa del flyer'}
            />
            {activeImage && (
              <button
                type="button"
                className={`studio-crop ${dragging ? 'is-dragging' : ''}`}
                aria-label="Encuadrar la foto. Arrastrá o usá las flechas del teclado"
                onPointerDown={dragStart}
                onPointerMove={dragMove}
                onPointerUp={dragEnd}
                onPointerCancel={dragEnd}
                onKeyDown={handleCropKey}
              />
            )}
            {guides && <div className="studio-guides" aria-hidden="true" />}
            {!article && (
              <div className="studio-overlay is-empty">
                <strong>{articleState === 'loading' ? 'Cargando la noticia…' : articleState === 'missing' ? 'No encontramos esa noticia' : 'Elegí una noticia o creá un flyer libre'}</strong>
                {articleState !== 'loading' && (
                  <button type="button" className="btn-secondary" onClick={() => selectArticle(FREE_FLYER)}>Crear flyer libre</button>
                )}
              </div>
            )}
            {article && activeItem?.kind === 'cover' && photoState === 'loading' && <div className="studio-overlay"><strong>Cargando la foto…</strong></div>}
            {article && activeItem?.kind === 'cover' && photoState === 'none' && (
              <div className="studio-overlay">
                <strong>{isFree ? 'Subí una foto para el flyer' : 'Esta noticia no tiene foto'}</strong>
                <label className="btn-secondary">Subir foto<input className="visually-hidden" type="file" accept={ACCEPT} onChange={handleUpload} /></label>
              </div>
            )}
            {article && activeItem?.kind === 'cover' && photoState === 'error' && (
              <div className="studio-overlay" role="alert">
                <strong>No se pudo cargar la foto</strong>
                <button type="button" className="btn-secondary" onClick={() => setPhotoAttempt(attempt => attempt + 1)}>Reintentar</button>
                <label className="btn-secondary">Reemplazar<input className="visually-hidden" type="file" accept={ACCEPT} onChange={handleUpload} /></label>
              </div>
            )}
            {slideNeedsUpload && (
              <div className="studio-overlay">
                <strong>Subí la foto de esta placa</strong>
                <label className="btn-secondary">Subir foto<input className="visually-hidden" type="file" accept={ACCEPT} onChange={event => handleSlideUpload(activeSlide.id, event)} /></label>
              </div>
            )}
          </div>

          <div className="studio-controls">
            <label className="studio-zoom">
              Zoom
              <input
                type="range"
                min="1"
                max="2.5"
                step="0.01"
                value={activeCrop?.zoom ?? 1}
                disabled={!activeImage}
                onChange={event => updateCrop({ zoom: Number(event.target.value) })}
              />
            </label>
            <button type="button" className="btn-secondary" disabled={!activeImage} onClick={() => updateCrop({ ...RESET_CROP })}>Centrar</button>
            <label className="studio-check">
              <input type="checkbox" checked={guides} onChange={event => setGuides(event.target.checked)} />
              Recorte de perfil
            </label>
          </div>
          {lowResolution && <p className="studio-warning">Con este encuadre la foto pierde definición.</p>}
          {textOverflow && <p className="studio-warning">Hay tanto texto que, aun en letra mínima, no entra completo en la placa.</p>}

          {fields && isCarousel && (
            <SlideStrip
              items={items}
              active={activeIndex}
              onSelect={setActive}
              paintFor={index => ctx => paintItem(ctx, index)}
              onAdd={addSlide}
              canAdd={fields.slides.length < maxInnerSlides}
              onBuild={() => buildFromArticle()}
              canBuild={Boolean(article && !isFree)}
              building={building}
              closing={fields.closing}
              onToggleClosing={closing => update({ closing })}
            />
          )}
        </main>

        <section className="studio-fields" data-tab={mobileTab} aria-label="Contenido del flyer">
          <div className="studio-mobile-tabs" role="tablist" aria-label="Controles del flyer">
            {MOBILE_TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={mobileTab === id} onClick={() => setMobileTab(id)}>{label}</button>
            ))}
          </div>

          {!fields ? (
            <p className="studio-empty">Los textos de la noticia aparecen acá.</p>
          ) : (
            <>
              <div className="studio-field" data-group="diseno">
                <span className="studio-label">Formato</span>
                <div className="studio-format studio-mode" role="group" aria-label="Flyer único o carrusel">
                  <button type="button" aria-pressed={!isCarousel} onClick={() => setCarousel(false)}>Flyer único</button>
                  <button type="button" aria-pressed={isCarousel} onClick={() => setCarousel(true)} disabled={building}>Carrusel</button>
                </div>
                {isCarousel && <small className="studio-hint">La portada usa el diseño elegido; las placas siguientes cuentan el desarrollo.</small>}
              </div>
              <div data-group="diseno" className="studio-group">
                <TemplatePicker
                  value={template}
                  onChange={id => { update({ template: id }); setActive(0); }}
                  paintFor={id => ctx => paintItem(ctx, 0, id)}
                />
              </div>

              {activeSlide ? (
                <SlideEditor
                  slide={activeSlide}
                  number={activeIndex + 1}
                  total={items.length}
                  hasCoverPhoto={photoState === 'ready'}
                  hasUpload={Boolean(slideImages[activeSlide.id])}
                  onChange={patch => updateSlide(activeSlide.id, patch)}
                  onUpload={event => handleSlideUpload(activeSlide.id, event)}
                  onMove={direction => moveSlide(activeSlide.id, direction)}
                  onRemove={() => removeSlide(activeSlide.id)}
                  canMoveBack={activeIndex > 1}
                  canMoveForward={activeIndex < fields.slides.length}
                />
              ) : activeItem?.kind === 'closing' ? (
                <div className="studio-slide-head" data-group="texto">
                  <strong>Placa final</strong>
                  <small className="studio-hint">Invita a leer la nota completa en el sitio. Se quita desde la tira de placas.</small>
                </div>
              ) : (
                <>
                  {isFree && <p className="studio-free-note" data-group="texto">Flyer libre: no está asociado a ninguna noticia.</p>}
                  <label className="studio-field" data-group="texto">
                    <span>{template === 'cita' ? 'Frase' : 'Título para redes'}</span>
                    <textarea
                      className="is-title"
                      rows={3}
                      value={fields.title}
                      placeholder={isFree ? 'Escribí el título del flyer' : undefined}
                      onChange={event => update({ title: event.target.value })}
                    />
                  </label>
                  {titleEdited && (
                    <div className="studio-original" data-group="texto">
                      <span>Original: {article.title}</span>
                      <button type="button" className="studio-link-button" onClick={() => update({ title: article.title })}>Volver al título original</button>
                    </div>
                  )}

                  <div className="studio-field" data-group="texto">
                    <label className="studio-check is-between">
                      {template === 'cita' ? 'Sumar quién lo dijo' : 'Sumar bajada'}
                      <input type="checkbox" checked={fields.showExcerpt} onChange={event => update({ showExcerpt: event.target.checked })} />
                    </label>
                    {fields.showExcerpt && (
                      <label className="studio-field">
                        <span>{excerptLabel(template)}</span>
                        <textarea rows={template === 'cita' ? 2 : 4} value={fields.excerpt} onChange={event => update({ excerpt: event.target.value })} />
                      </label>
                    )}
                    <small className="studio-hint">El texto se achica solo para entrar en el flyer, sin límite de caracteres ni de renglones.</small>
                  </div>

                  <label className="studio-field" data-group="etiquetas">
                    <span>{template === 'urgente' ? 'Sección (junto a «Último momento»)' : 'Etiqueta superior'}</span>
                    <input type="text" maxLength={LABEL_MAX} value={fields.section} onChange={event => update({ section: event.target.value })} />
                  </label>
                  <label className="studio-field" data-group="etiquetas">
                    <span>Etiqueta inferior</span>
                    <input type="text" maxLength={LABEL_MAX} value={fields.pill} onChange={event => update({ pill: event.target.value })} />
                  </label>

                  <div className="studio-photo" data-group="foto">
                    <span className="studio-label">Foto de portada</span>
                    <label className="btn-secondary">
                      {photoState === 'none' ? 'Subir foto' : 'Reemplazar foto'}
                      <input className="visually-hidden" type="file" accept={ACCEPT} onChange={handleUpload} />
                    </label>
                    {uploadUrl && articleCover && (
                      <button type="button" className="studio-link-button" onClick={() => { clearUpload(); update({ crop: { ...RESET_CROP } }); }}>Usar la foto de la noticia</button>
                    )}
                  </div>
                </>
              )}

              <div className="studio-photo" data-group="foto">
                <FilterPicker value={fields.filter} onChange={filter => update({ filter })} photo={activeImage || photo} crop={activeCrop || fields.crop} />
                <small>
                  {isCarousel ? 'El filtro se aplica a todas las fotos del carrusel. ' : ''}
                  {isFree ? 'Los textos del flyer libre quedan guardados en este navegador.' : 'Los cambios quedan en el flyer. La noticia no se modifica.'}
                </small>
                <button type="button" className="studio-link-button" onClick={resetFlyer}>Restablecer el flyer</button>
              </div>
            </>
          )}
        </section>
      </div>

      {publishing && (
        <PublishDialog article={article} buildImages={() => renderAll('image/jpeg')} onClose={() => setPublishing(false)} />
      )}
    </>
  );
}
