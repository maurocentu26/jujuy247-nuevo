'use client';

import { TEMPLATES } from '../../../../lib/flyer/templates.mjs';
import FlyerThumb from './FlyerThumb';

// Los cinco diseños de portada, cada uno con la vista previa del flyer actual.
export default function TemplatePicker({ value, onChange, paintFor }) {
  const selected = TEMPLATES.find(template => template.id === value) || TEMPLATES[0];
  return (
    <fieldset className="studio-templates">
      <legend className="studio-label">Diseño de la portada</legend>
      <div className="studio-template-list">
        {TEMPLATES.map(({ id, label }) => (
          <label key={id} className={`studio-template ${value === id ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="flyer-template"
              value={id}
              className="visually-hidden"
              checked={value === id}
              onChange={() => onChange(id)}
            />
            <FlyerThumb width={88} paint={paintFor(id)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <small className="studio-hint">{selected.hint}</small>
    </fieldset>
  );
}
