'use client';

import { SLIDE_PHOTO_SOURCES } from '../../../../lib/flyer/templates.mjs';

const ACCEPT = 'image/jpeg,image/png,image/webp';

// Controles de una placa interna del carrusel.
export default function SlideEditor({
  slide,
  number,
  total,
  hasCoverPhoto,
  hasUpload,
  onChange,
  onUpload,
  onMove,
  onRemove,
  canMoveBack,
  canMoveForward,
}) {
  return (
    <>
      <div className="studio-slide-head" data-group="texto">
        <strong>Placa {number} de {total}</strong>
        <div className="studio-slide-order">
          <button type="button" className="btn-secondary" onClick={() => onMove(-1)} disabled={!canMoveBack} aria-label="Mover la placa a la izquierda">←</button>
          <button type="button" className="btn-secondary" onClick={() => onMove(1)} disabled={!canMoveForward} aria-label="Mover la placa a la derecha">→</button>
          <button type="button" className="btn-secondary is-danger" onClick={onRemove}>Quitar</button>
        </div>
      </div>

      <label className="studio-field" data-group="texto">
        <span>Subtítulo (opcional)</span>
        <input type="text" value={slide.heading} placeholder="Por ejemplo: Qué pasó" onChange={event => onChange({ heading: event.target.value })} />
      </label>
      <label className="studio-field" data-group="texto">
        <span>Texto de la placa</span>
        <textarea rows={9} value={slide.text} onChange={event => onChange({ text: event.target.value })} />
      </label>
      <small className="studio-hint" data-group="texto">Cada renglón nuevo arranca un párrafo. La letra se ajusta sola al largo del texto.</small>

      <fieldset className="studio-slide-photo" data-group="foto">
        <legend className="studio-label">Foto de la placa</legend>
        {SLIDE_PHOTO_SOURCES.map(([value, label]) => (
          <label key={value} className="studio-check">
            <input
              type="radio"
              name={`slide-photo-${slide.id}`}
              value={value}
              checked={slide.photo === value}
              disabled={value === 'cover' && !hasCoverPhoto}
              onChange={() => onChange({ photo: value, crop: { zoom: 1, x: 0, y: 0 } })}
            />
            {label}
          </label>
        ))}
        {slide.photo === 'upload' && (
          <label className="btn-secondary">
            {hasUpload ? 'Reemplazar foto' : 'Subir foto'}
            <input className="visually-hidden" type="file" accept={ACCEPT} onChange={onUpload} />
          </label>
        )}
        {slide.photo === 'upload' && !hasUpload && <small className="studio-hint">Las fotos subidas no se guardan al recargar: subila de nuevo.</small>}
      </fieldset>
    </>
  );
}
