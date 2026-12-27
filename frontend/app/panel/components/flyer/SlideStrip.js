'use client';

import FlyerThumb from './FlyerThumb';

function itemLabel(item, index) {
  if (item.kind === 'cover') return 'Portada';
  if (item.kind === 'closing') return 'Cierre';
  return String(index + 1);
}

// Tira de placas del carrusel: elegir cuál se edita, sumar placas y armarlas desde la nota.
export default function SlideStrip({
  items,
  active,
  onSelect,
  paintFor,
  onAdd,
  canAdd,
  onBuild,
  canBuild,
  building,
  closing,
  onToggleClosing,
}) {
  return (
    <div className="studio-strip">
      <div className="studio-strip-list" role="listbox" aria-label="Placas del carrusel">
        {items.map((item, index) => (
          <button
            key={item.kind === 'slide' ? item.slide.id : item.kind}
            type="button"
            role="option"
            aria-selected={active === index}
            className="studio-strip-item"
            onClick={() => onSelect(index)}
          >
            <FlyerThumb width={68} paint={paintFor(index)} />
            <span>{itemLabel(item, index)}</span>
          </button>
        ))}
        <button type="button" className="studio-strip-add" onClick={onAdd} disabled={!canAdd} title={canAdd ? undefined : 'Instagram permite hasta 20 placas'}>
          <span aria-hidden="true">+</span>
          Placa
        </button>
      </div>
      <div className="studio-strip-actions">
        {canBuild && (
          <button type="button" className="btn-secondary" onClick={onBuild} disabled={building}>
            {building ? 'Armando…' : 'Armar con el desarrollo de la nota'}
          </button>
        )}
        <label className="studio-check">
          <input type="checkbox" checked={closing} onChange={event => onToggleClosing(event.target.checked)} />
          Placa final «Leé la nota completa»
        </label>
      </div>
    </div>
  );
}
