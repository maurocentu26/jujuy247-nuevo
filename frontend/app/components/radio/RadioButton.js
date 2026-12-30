'use client';

import { FiPause, FiPlay, FiVolume2, FiVolumeX, FiX } from 'react-icons/fi';
import { useRadio } from './RadioProvider';

const STATUS_TEXT = {
  loading: 'Conectando…',
  reconnecting: 'Reconectando…',
  error: 'Sin señal. Probá de nuevo en unos minutos.',
};

/** Texto de la segunda línea: el estado de la conexión o el tema que suena. */
function nowText({ status, title, detail }) {
  return STATUS_TEXT[status] || (detail ? `${title} · ${detail}` : title);
}

function Bars({ active }) {
  return <span className={active ? 'radio-bars is-active' : 'radio-bars'} aria-hidden="true"><i /><i /><i /></span>;
}

/** Control de la radio en la cabecera. En el celular el tema va en RadioNowLine. */
export default function RadioButton() {
  const radio = useRadio();
  if (!radio) return null;
  const { name, status, active, open, isLive, volume, toggle, close, setVolume } = radio;
  const playLabel = active ? 'Pausar la radio' : 'Escuchar la radio';

  if (!open) {
    return (
      <button type="button" className="radio-start" onClick={toggle} aria-label={`Escuchar ${name}`}>
        <FiPlay size={14} aria-hidden="true" />
        <span>Radio</span>
      </button>
    );
  }

  const text = nowText(radio);
  return (
    <div className="radio-control" role="group" aria-label={name}>
      <button type="button" className="radio-control-play" onClick={toggle} aria-label={playLabel}>
        {active ? <FiPause size={16} aria-hidden="true" /> : <FiPlay size={16} aria-hidden="true" />}
      </button>
      <div className="radio-control-info">
        <p className="radio-control-station">
          <Bars active={status === 'playing'} />
          {isLive ? <span className="radio-live">En vivo</span> : null}
          <span>{name}</span>
        </p>
        <p className="radio-control-title" title={text} aria-live="polite">{text}</p>
      </div>
      <label className="radio-control-volume" title="Volumen">
        {volume > 0 ? <FiVolume2 size={15} aria-hidden="true" /> : <FiVolumeX size={15} aria-hidden="true" />}
        <input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Volumen de la radio" onChange={event => setVolume(Number(event.target.value))} />
      </label>
      <button type="button" className="radio-control-close" onClick={close} aria-label="Cerrar la radio">
        <FiX size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Línea fina debajo del logo, sólo en el celular: qué suena y cerrar. */
export function RadioNowLine() {
  const radio = useRadio();
  if (!radio?.open) return null;
  const text = nowText(radio);
  return (
    <div className="radio-now-line">
      <Bars active={radio.status === 'playing'} />
      {radio.isLive ? <span className="radio-live">En vivo</span> : null}
      <p title={text}>{text}</p>
      <button type="button" onClick={radio.close} aria-label="Cerrar la radio"><FiX size={16} aria-hidden="true" /></button>
    </div>
  );
}
