'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS, textProblem } from '../../../../lib/social/captions.mjs';

const NETWORK_NAMES = { facebook: 'Facebook', instagram: 'Instagram' };

async function requestJson(url, options) {
  const res = await fetch(url, { cache: 'no-store', ...options });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'No se pudo completar el pedido.'), { code: json.code });
  return json;
}

function postJson(url, body) {
  return requestJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function postSummary(post) {
  if (post.status === 'publishing') return { kind: 'warn', text: 'Publicando' };
  if (post.status === 'failed') return { kind: 'error', text: post.error || 'No se publicó' };
  if (post.dry_run) return { kind: 'warn', text: 'Simulada: no salió en la red' };
  const base = 'Publicada';
  if (post.comment_status === 'failed') return { kind: 'error', text: `${base}. Falló el primer comentario: ${post.comment_error}` };
  if (post.comment_status === 'pending') return { kind: 'warn', text: `${base}. Falta confirmar el primer comentario` };
  return { kind: 'ok', text: post.comment_status === 'published' ? `${base}, con el enlace comentado` : base };
}

function canRetry(post) {
  return post.status !== 'published' || ['failed', 'pending'].includes(post.comment_status);
}

function postDate(value) {
  const date = new Date(value || '');
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })
    : '';
}

export default function PublishDialog({ article, buildImages, onClose }) {
  const dialogRef = useRef(null);
  const uploadsRef = useRef(null);
  const keysRef = useRef({});
  const [images, setImages] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [info, setInfo] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [posts, setPosts] = useState([]);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState('');

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  // Las placas se generan al abrir: el diálogo es modal, así que el flyer no cambia mientras tanto.
  useEffect(() => {
    let active = true;
    let urls = [];
    buildImages()
      .then(blobs => {
        if (!active) return;
        urls = blobs.map(blob => URL.createObjectURL(blob));
        setImages(blobs);
        setPreviews(urls);
      })
      .catch(() => { if (active) setError('No se pudieron generar las placas.'); });
    return () => {
      active = false;
      urls.forEach(url => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    const json = await requestJson(`/api/panel/social/posts?article=${article.id}`);
    setInfo(json);
    setPosts(json.posts);
    return json;
  }, [article.id]);

  useEffect(() => {
    load()
      .then(json => setDrafts(Object.fromEntries(json.networks.map(network => [
        network.id, { selected: network.ready, caption: network.caption, comment: network.comment },
      ]))))
      .catch(reason => setError(reason.message));
  }, [load]);

  const selected = info?.networks.filter(network => drafts[network.id]?.selected) || [];
  const invalid = selected.some(network => textProblem(network.id, drafts[network.id]));
  const canSend = Boolean(info?.allowed) && images.length > 0 && selected.length > 0 && !invalid && !busy;

  function updateDraft(id, patch) {
    setDrafts(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }));
    setErrors(prev => ({ ...prev, [id]: '' }));
  }

  async function uploadImages() {
    if (uploadsRef.current) return uploadsRef.current;
    const ids = [];
    for (const [index, blob] of images.entries()) {
      setBusy(`Subiendo placa ${index + 1} de ${images.length}…`);
      const form = new FormData();
      form.append('file', new File([blob], `redes-${article.slug || article.id}-${index + 1}.jpg`, { type: 'image/jpeg' }));
      ids.push((await requestJson('/api/panel/upload', { method: 'POST', body: form })).fileId);
    }
    uploadsRef.current = ids;
    return ids;
  }

  async function publishTo(network, ids) {
    const { caption, comment } = drafts[network.id];
    // La clave se conserva hasta tener respuesta: si se corta la conexión, repetir no publica dos veces.
    keysRef.current[network.id] ||= crypto.randomUUID();
    const body = { article: article.id, network: network.id, caption, comment, images: ids, key: keysRef.current[network.id] };
    try {
      await postJson('/api/panel/social/posts', body);
    } catch (reason) {
      if (reason.code !== 'already_published') throw reason;
      if (!window.confirm(`${reason.message} ¿Publicarla otra vez?`)) return;
      await postJson('/api/panel/social/posts', { ...body, again: true });
    }
    delete keysRef.current[network.id];
    setDrafts(prev => ({ ...prev, [network.id]: { ...prev[network.id], selected: false } }));
  }

  async function handlePublish() {
    if (!canSend) return;
    setError('');
    setErrors({});
    try {
      const ids = await uploadImages();
      for (const network of selected) {
        setBusy(`Publicando en ${network.label}…`);
        try {
          await publishTo(network, ids);
        } catch (reason) {
          setErrors(prev => ({ ...prev, [network.id]: reason.message }));
        }
      }
      await load();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy('');
    }
  }

  async function handleRetry(post) {
    setError('');
    setBusy('Reintentando…');
    const url = `/api/panel/social/posts/${post.id}/retry`;
    try {
      try {
        await postJson(url, {});
      } catch (reason) {
        if (reason.code !== 'uncertain') throw reason;
        if (!window.confirm(`${reason.message}\n\n¿Ya revisaste y querés reintentar?`)) return;
        await postJson(url, { confirmed: true });
      }
      await load();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="publish-dialog"
      aria-labelledby="publish-title"
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={onClose}
    >
      <header className="publish-head">
        <h2 id="publish-title">Publicar en redes</h2>
        <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => dialogRef.current?.close()}>Cerrar</button>
      </header>

      <div className="publish-body">
        <p className="mesa-modal-quote">{article.title}</p>
        {info?.dryRun && <p className="publish-banner">Modo simulado: se guarda el registro, pero nada sale en las redes.</p>}
        {info && !info.allowed && <p className="publish-banner">Tu rol no puede publicar en redes. Pedile el permiso a quien administra el panel.</p>}
        {error && <p className="mesa-modal-error" role="alert">{error}</p>}

        <div className="publish-images" aria-label={`${images.length} placas para publicar`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {previews.map((url, index) => <img key={url} src={url} alt={`Placa ${index + 1}`} />)}
          {!previews.length && !error && <span>Generando las placas…</span>}
        </div>

        {!info && !error && <p>Cargando las redes…</p>}
        {info?.networks.map(network => {
          const draft = drafts[network.id];
          if (!draft) return null;
          const limits = LIMITS[network.id];
          const invalidText = draft.selected ? textProblem(network.id, draft) : '';
          return (
            <section key={network.id} className="publish-network" aria-label={network.label}>
              <label className="studio-check">
                <input
                  type="checkbox"
                  checked={draft.selected}
                  disabled={!network.ready || Boolean(busy)}
                  onChange={event => updateDraft(network.id, { selected: event.target.checked })}
                />
                {network.label}
              </label>
              {!network.ready && <small className="studio-hint">Falta configurar la cuenta en el servidor.</small>}
              {draft.selected && (
                <>
                  <label className="studio-field">
                    <span>Texto de la publicación</span>
                    <textarea rows={6} value={draft.caption} disabled={Boolean(busy)} onChange={event => updateDraft(network.id, { caption: event.target.value })} />
                    <small className="studio-hint">{draft.caption.length} de {limits.caption} caracteres</small>
                  </label>
                  <label className="studio-field">
                    <span>Primer comentario</span>
                    <textarea rows={2} value={draft.comment} disabled={Boolean(busy)} onChange={event => updateDraft(network.id, { comment: event.target.value })} />
                    <small className="studio-hint">
                      {network.id === 'instagram' ? 'Instagram muestra el enlace como texto: no se puede tocar. ' : ''}
                      Vacío, no se comenta.
                    </small>
                  </label>
                </>
              )}
              {(errors[network.id] || invalidText) && <p className="mesa-modal-error" role="alert">{errors[network.id] || invalidText}</p>}
            </section>
          );
        })}

        {posts.length > 0 && (
          <section className="publish-history" aria-label="Historial">
            <h3>Historial de esta noticia</h3>
            <ul>
              {posts.map(post => {
                const summary = postSummary(post);
                return (
                  <li key={post.id}>
                    <div>
                      <strong>{NETWORK_NAMES[post.network] || post.network}</strong>
                      <span className={`publish-state is-${summary.kind}`}>{summary.text}</span>
                      <small>{[postDate(post.date_created), post.author].filter(Boolean).join(' · ')}</small>
                    </div>
                    {post.permalink && <a href={post.permalink} target="_blank" rel="noopener noreferrer">Ver</a>}
                    {info?.allowed && canRetry(post) && (
                      <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => handleRetry(post)}>Reintentar</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <footer className="publish-foot">
        <p role="status">{busy}</p>
        <button type="button" className="btn-primary" disabled={!canSend} onClick={handlePublish}>
          {info?.dryRun ? 'Simular publicación' : `Publicar en ${selected.length === 1 ? selected[0].label : `${selected.length} redes`}`}
        </button>
      </footer>
    </dialog>
  );
}
