'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FiChevronDown, FiChevronUp, FiExternalLink, FiMenu } from 'react-icons/fi';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';
import { moveItem } from '../../../lib/category-order.mjs';

function sameOrder(a, b) {
  return a.length === b.length && a.every((item, i) => item.id === b[i].id);
}

export default function SectionOrder() {
  const [saved, setSaved] = useState([]);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [dragIndex, setDragIndex] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/panel/categories', { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'No se pudieron cargar las secciones.');
      const list = Array.isArray(json?.data) ? json.data : [];
      setSaved(list);
      setSections(list);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const dirty = !sameOrder(sections, saved);

  function move(from, to) {
    setSections(current => moveItem(current, from, to));
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch('/api/panel/categories', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: sections.map(s => s.id) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'No se pudo guardar el orden.');
      const list = Array.isArray(json?.data) && json.data.length ? json.data : sections;
      setSaved(list);
      setSections(list);
      setToast('Orden guardado. El diario lo muestra en unos segundos.');
    } catch (err) {
      setToast(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <header className="mesa-topbar">
        <Link href="/panel" className="mesa-topbar-brand" aria-label="Jujuy247, inicio del panel"><BrandMark size={28} /></Link>
        <h1>Secciones</h1>
        <div className="mesa-topbar-actions">
          <ThemeToggle />
          <a href="/" target="_blank" rel="noreferrer" className="btn-secondary">
            <FiExternalLink aria-hidden="true" /> Ver en el diario
          </a>
        </div>
      </header>

      <div className="sections-page">
        <p className="sections-help">
          Ordená las secciones como querés que aparezcan en la portada, el menú superior y el pie del diario.
          Arrastrá una fila o usá las flechas, y después tocá <strong>Guardar orden</strong>.
        </p>

        <div className="mesa-list">
          {loading ? (
            <div className="mesa-state">Cargando secciones…</div>
          ) : loadError ? (
            <div className="mesa-state">
              <p>{loadError}</p>
              <button type="button" className="btn-secondary" onClick={load}>Reintentar</button>
            </div>
          ) : sections.length === 0 ? (
            <div className="mesa-state">Todavía no hay secciones cargadas.</div>
          ) : (
            <ol className="sections-list">
              {sections.map((section, index) => (
                <li
                  key={section.id}
                  className={dragIndex === index ? 'sections-row is-dragging' : 'sections-row'}
                  draggable
                  onDragStart={event => { setDragIndex(index); event.dataTransfer.effectAllowed = 'move'; }}
                  onDragOver={event => {
                    event.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) {
                      move(dragIndex, index);
                      setDragIndex(index);
                    }
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  onDrop={event => { event.preventDefault(); setDragIndex(null); }}
                >
                  <FiMenu className="sections-grip" aria-hidden="true" />
                  <span className="sections-pos">{index + 1}</span>
                  <span className="sections-name">{section.name}</span>
                  <span className="sections-actions">
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => move(index, index - 1)}
                      disabled={index === 0 || saving}
                      aria-label={`Subir ${section.name}`}
                    >
                      <FiChevronUp aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => move(index, index + 1)}
                      disabled={index === sections.length - 1 || saving}
                      aria-label={`Bajar ${section.name}`}
                    >
                      <FiChevronDown aria-hidden="true" />
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="sections-footer">
          <button type="button" className="btn-secondary" disabled={!dirty || saving} onClick={() => setSections(saved)}>
            Descartar cambios
          </button>
          <button type="button" className="btn-primary" disabled={!dirty || saving} onClick={save}>
            {saving ? 'Guardando…' : 'Guardar orden'}
          </button>
        </div>
      </div>

      {toast && <div className="panel-toast" role="status">{toast}</div>}
    </>
  );
}
