// Arma las placas del carrusel a partir del desarrollo de la noticia. Sin dependencias del navegador.

// Markdown de la nota a texto plano, bloque por bloque. Los subtítulos quedan marcados.
export function markdownBlocks(markdown) {
  const blocks = [];
  for (const raw of String(markdown || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const lines = raw.split('\n').map(line => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    const heading = /^#{1,6}\s+(.*)$/.exec(lines[0]);
    if (heading) {
      blocks.push({ type: 'heading', text: cleanInline(heading[1]) });
      lines.shift();
      if (!lines.length) continue;
    }
    const text = lines
      .filter(line => !/^!\[[^\]]*\]\([^)]*\)$/.test(line))
      .filter(line => !/^https?:\/\/\S+$/.test(line))
      .map(line => cleanInline(line.replace(/^>\s?/, '').replace(/^[-*+]\s+/, '• ')))
      .filter(Boolean)
      .join(' ');
    if (text) blocks.push({ type: 'text', text });
  }
  return blocks;
}

function cleanInline(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Un párrafo más largo que una placa se corta entre oraciones; si una oración sola no entra, entre palabras.
function splitLong(text, maxChars) {
  if (text.length <= maxChars) return [text];
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+["»”')]*|$)\s*/g)?.map(part => part.trim()).filter(Boolean) || [text];
  const chunks = [];
  let current = '';
  const push = piece => {
    const candidate = current ? `${current} ${piece}` : piece;
    if (current && candidate.length > maxChars) {
      chunks.push(current);
      current = piece;
    } else {
      current = candidate;
    }
  };
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      push(sentence);
      continue;
    }
    for (const word of sentence.split(/\s+/)) push(word);
  }
  if (current) chunks.push(current);
  return chunks;
}

// Devuelve { slides: [{ heading, text }], truncated }. Cada placa junta párrafos hasta `maxChars`.
export function markdownToSlides(markdown, { maxChars = 420, maxSlides = 8 } = {}) {
  const slides = [];
  let current = null;
  let truncated = false;

  const close = () => {
    if (current && (current.text || current.heading)) slides.push(current);
    current = null;
  };

  for (const block of markdownBlocks(markdown)) {
    if (block.type === 'heading') {
      close();
      current = { heading: block.text, text: '' };
      continue;
    }
    for (const piece of splitLong(block.text, maxChars)) {
      if (current && current.text && `${current.text}\n${piece}`.length > maxChars) close();
      if (!current) current = { heading: '', text: '' };
      current.text = current.text ? `${current.text}\n${piece}` : piece;
    }
  }
  close();

  const withText = slides.filter(slide => slide.text);
  if (withText.length > maxSlides) truncated = true;
  return { slides: withText.slice(0, maxSlides), truncated };
}
