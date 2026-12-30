'use client';

import { FiPause, FiRadio } from 'react-icons/fi';
import { useRadio } from './RadioProvider';

export default function RadioButton() {
  const radio = useRadio();
  if (!radio) return null;
  const label = radio.active ? 'Pausar la radio' : 'Escuchá la radio';
  return (
    <button type="button" className="radio-button" onClick={radio.toggle} aria-label={label}>
      {radio.active ? <FiPause size={18} aria-hidden="true" /> : <FiRadio size={18} aria-hidden="true" />}
      <span>{label}</span>
    </button>
  );
}
