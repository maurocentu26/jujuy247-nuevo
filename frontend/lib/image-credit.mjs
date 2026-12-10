// Texto de una foto del cuerpo o de una galería: "Epígrafe | Crédito".
// Lo que está a la derecha del primer "|" es el crédito. Sin "|" es solo epígrafe,
// como las notas publicadas antes de este formato.
export const CAPTION_PLACEHOLDER = 'Epígrafe';
export const CREDIT_PLACEHOLDER = 'Crédito';

const PLACEHOLDERS = new Set([CAPTION_PLACEHOLDER, CREDIT_PLACEHOLDER].map(s => s.toLowerCase()));

function clean(text) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return PLACEHOLDERS.has(value.toLowerCase()) ? '' : value;
}

export function splitCaptionCredit(text) {
  const raw = String(text || '');
  const cut = raw.indexOf('|');
  const caption = clean(cut === -1 ? raw : raw.slice(0, cut));
  const credit = cut === -1 ? '' : clean(raw.slice(cut + 1)).replace(/^(foto|fotos|crédito|credito)\s*:\s*/i, '').trim();
  return { caption, credit };
}

// Texto que se muestra al lector para el crédito.
export function creditLabel(credit) {
  const value = String(credit || '').trim().replace(/^(foto|fotos|crédito|credito)\s*:\s*/i, '').trim();
  return value ? `Foto: ${value}` : '';
}

export const IMAGE_TEXT_TEMPLATE = `${CAPTION_PLACEHOLDER} | ${CREDIT_PLACEHOLDER}`;
