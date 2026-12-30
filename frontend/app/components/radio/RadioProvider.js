'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { freshStreamUrl, normalizeNowPlaying, radioLabels, readRadioConfig, retryDelay } from '../../../lib/radio.mjs';

// Next reemplaza estas variables durante el build, así que hay que nombrarlas completas.
const CONFIG = readRadioConfig({
  streamUrl: process.env.NEXT_PUBLIC_RADIO_STREAM_URL,
  nowPlayingUrl: process.env.NEXT_PUBLIC_RADIO_NOWPLAYING_URL,
  name: process.env.NEXT_PUBLIC_RADIO_NAME,
});

const POLL_MS = 18000;
const STALL_MS = 10000; // Sin audio nuevo durante este tiempo, se reconecta.
const STABLE_MS = 10000; // Si sonó este tiempo, los reintentos vuelven a empezar.

const RadioContext = createContext(null);

/** Estado de la radio, o null si está apagada. */
export function useRadio() {
  return useContext(RadioContext);
}

export default function RadioProvider({ children }) {
  return CONFIG ? <ActiveRadio>{children}</ActiveRadio> : children;
}

function ActiveRadio({ children }) {
  const audioRef = useRef(null);
  const wanted = useRef(false); // Lo que pidió el lector, aunque la conexión esté caída.
  const attempts = useRef(0);
  const playingSince = useRef(0);
  const retryTimer = useRef(null);
  const stallTimer = useRef(null);

  const [status, setStatus] = useState('idle'); // idle | loading | playing | reconnecting | error
  const [open, setOpen] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [nowPlaying, setNowPlaying] = useState(null);

  const clearTimers = useCallback(() => {
    clearTimeout(retryTimer.current);
    clearTimeout(stallTimer.current);
    retryTimer.current = null;
    stallTimer.current = null;
  }, []);

  // Sin `src` el navegador corta la descarga; con sólo pausar seguiría consumiendo datos.
  const release = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  const stop = useCallback((nextStatus = 'idle') => {
    wanted.current = false;
    playingSince.current = 0;
    clearTimers();
    release();
    setStatus(nextStatus);
  }, [clearTimers, release]);

  const connectRef = useRef(null);

  const retry = useCallback(() => {
    if (!wanted.current || retryTimer.current) return;
    clearTimers();
    if (playingSince.current && Date.now() - playingSince.current > STABLE_MS) attempts.current = 0;
    playingSince.current = 0;
    const delay = retryDelay(attempts.current);
    if (delay === null) {
      stop('error');
      return;
    }
    attempts.current += 1;
    setStatus('reconnecting');
    retryTimer.current = setTimeout(() => connectRef.current(), delay);
  }, [clearTimers, stop]);

  const watchStall = useCallback(() => {
    if (!wanted.current || stallTimer.current || retryTimer.current) return;
    stallTimer.current = setTimeout(retry, STALL_MS);
  }, [retry]);

  const connect = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !wanted.current) return;
    clearTimers();
    audio.src = freshStreamUrl(CONFIG.streamUrl);
    watchStall();
    audio.play().catch(error => {
      if (error?.name === 'NotAllowedError') stop();
      else if (error?.name !== 'AbortError') retry();
    });
  }, [clearTimers, retry, stop, watchStall]);
  useEffect(() => { connectRef.current = connect; }, [connect]);

  const play = useCallback(() => {
    if (wanted.current) return;
    wanted.current = true;
    attempts.current = 0;
    setOpen(true);
    setStatus('loading');
    connect();
  }, [connect]);

  const toggle = useCallback(() => {
    if (wanted.current) stop();
    else play();
  }, [play, stop]);

  const close = useCallback(() => {
    stop();
    setOpen(false);
  }, [stop]);

  const setVolume = useCallback(value => {
    if (audioRef.current) audioRef.current.volume = value;
    setVolumeState(value);
  }, []);

  function handlePlaying() {
    clearTimeout(stallTimer.current);
    stallTimer.current = null;
    if (!wanted.current) return;
    playingSince.current ||= Date.now();
    setStatus('playing');
  }

  function handleTimeUpdate() {
    if (!stallTimer.current) return;
    clearTimeout(stallTimer.current);
    stallTimer.current = null;
  }

  // Una llamada u otra app puede pausar el audio sin pasar por nuestros botones.
  function handlePause(event) {
    if (wanted.current && !event.currentTarget.ended && !retryTimer.current) stop();
  }

  useEffect(() => {
    function handleOnline() {
      if (!wanted.current || !retryTimer.current) return;
      attempts.current = 0;
      connect();
    }
    // El video de YouTube corre en otro dominio: sólo se nota porque el foco pasa a su iframe.
    function handleBlur() {
      setTimeout(() => {
        const active = document.activeElement;
        if (wanted.current && active?.tagName === 'IFRAME' && /\byoutube(-nocookie)?\.com\/embed\//.test(active.src)) stop();
      }, 0);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('blur', handleBlur);
    };
  }, [connect, stop]);

  // Al entrar al panel el reproductor se desmonta.
  useEffect(() => () => {
    wanted.current = false;
    clearTimers();
    release();
  }, [clearTimers, release]);

  // Con la pestaña oculta sólo se consulta si está sonando, para la pantalla bloqueada.
  const active = status !== 'idle' && status !== 'error';
  useEffect(() => {
    if (!open || !CONFIG.nowPlayingUrl) return undefined;
    const controller = new AbortController();
    async function load() {
      if (document.hidden && !active) return;
      try {
        const res = await fetch(CONFIG.nowPlayingUrl, { cache: 'no-store', signal: controller.signal });
        const next = res.ok ? normalizeNowPlaying(await res.json()) : null;
        if (!controller.signal.aborted) setNowPlaying(next);
      } catch {
        // Sin este dato se muestra el nombre de la radio; el audio sigue igual.
        if (!controller.signal.aborted) setNowPlaying(null);
      }
    }
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [open, active]);

  const { title, detail } = radioLabels(nowPlaying, CONFIG.name);
  const artUrl = nowPlaying?.artUrl || '';

  useEffect(() => {
    if (!open || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title, artist: detail || CONFIG.name, album: CONFIG.name, artwork: [{ src: artUrl || '/apple-icon.png' }],
    });
    navigator.mediaSession.playbackState = active ? 'playing' : 'paused';
  }, [open, active, title, detail, artUrl]);

  useEffect(() => {
    if (!open || !('mediaSession' in navigator)) return undefined;
    const handlers = { play, pause: () => stop(), stop: () => stop() };
    for (const [action, handler] of Object.entries(handlers)) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* Acción no disponible. */ }
    }
    return () => {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      for (const action of Object.keys(handlers)) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch { /* Acción no disponible. */ }
      }
    };
  }, [open, play, stop]);

  const value = useMemo(() => ({
    name: CONFIG.name, status, active, open, title, detail, volume, isLive: Boolean(nowPlaying?.isLive), toggle, close, setVolume,
  }), [status, active, open, title, detail, volume, nowPlaying, toggle, close, setVolume]);

  return (
    <RadioContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={handlePlaying}
        onTimeUpdate={handleTimeUpdate}
        onPause={handlePause}
        onWaiting={watchStall}
        onStalled={watchStall}
        onEnded={retry}
        onError={retry}
      />
    </RadioContext.Provider>
  );
}
