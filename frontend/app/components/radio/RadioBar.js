'use client';

import { FiPause, FiPlay, FiVolume2, FiX } from 'react-icons/fi';
import { useRadio } from './RadioProvider';

const STATUS_TEXT = {
  loading: 'Conectando…',
  reconnecting: 'Se cortó la señal. Reconectando…',
  error: 'No pudimos conectar con la radio. Probá de nuevo en unos minutos.',
};

export default function RadioBar() {
  const radio = useRadio();
  if (!radio?.open) return null;
  const { name, status, active, title, detail, isLive, volume, toggle, close, setVolume } = radio;
  const message = STATUS_TEXT[status];
  return (
    <>
      {/* Deja lugar al final de la página para que la barra no tape el pie. */}
      <div className="radio-bar-space" aria-hidden="true" />
      <section className="radio-bar" aria-label={name}>
        <div className="radio-bar-inner">
          <button type="button" className="radio-bar-play" onClick={toggle} aria-label={active ? 'Pausar la radio' : 'Escuchar la radio'}>
            {active ? <FiPause size={22} aria-hidden="true" /> : <FiPlay size={22} aria-hidden="true" />}
          </button>
          <div className="radio-bar-info">
            <p className="radio-bar-station">
              {isLive ? <span className="radio-bar-live">En vivo</span> : null}
              <span>{name}</span>
            </p>
            <p className="radio-bar-title" aria-live="polite">
              {message || <><strong>{title}</strong>{detail ? <span> · {detail}</span> : null}</>}
            </p>
          </div>
          <label className="radio-bar-volume">
            <FiVolume2 size={18} aria-hidden="true" />
            <input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Volumen de la radio" onChange={event => setVolume(Number(event.target.value))} />
          </label>
          <button type="button" className="radio-bar-close" onClick={close} aria-label="Cerrar la radio">
            <FiX size={20} aria-hidden="true" />
          </button>
        </div>
      </section>
    </>
  );
}
