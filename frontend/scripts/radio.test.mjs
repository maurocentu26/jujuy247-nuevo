import test from 'node:test';
import assert from 'node:assert/strict';
import { freshStreamUrl, normalizeNowPlaying, radioLabels, readRadioConfig, retryDelay } from '../lib/radio.mjs';

const STREAM = 'https://radio.example.com/listen/jujuy/radio.mp3';

test('sin un stream válido la radio queda apagada', () => {
  assert.equal(readRadioConfig(), null);
  assert.equal(readRadioConfig({ streamUrl: '' }), null);
  assert.equal(readRadioConfig({ streamUrl: '   ' }), null);
  assert.equal(readRadioConfig({ streamUrl: 'radio.mp3' }), null);
  assert.equal(readRadioConfig({ streamUrl: 'javascript:alert(1)' }), null);
  assert.equal(readRadioConfig({ streamUrl: 'http://radio.example.com/radio.mp3' }), null);
});

test('la configuración acepta HTTPS, o HTTP sólo en la PC', () => {
  assert.deepEqual(readRadioConfig({ streamUrl: STREAM }), {
    streamUrl: STREAM, nowPlayingUrl: '', name: 'Radio Cadena Digital',
  });
  const local = readRadioConfig({
    streamUrl: 'http://localhost:8099/radio.wav', nowPlayingUrl: 'http://127.0.0.1:8099/np.json', name: ' Prueba ',
  });
  assert.equal(local.streamUrl, 'http://localhost:8099/radio.wav');
  assert.equal(local.nowPlayingUrl, 'http://127.0.0.1:8099/np.json');
  assert.equal(local.name, 'Prueba');
});

test('cada conexión usa una dirección distinta y conserva los parámetros', () => {
  assert.equal(freshStreamUrl(STREAM, 5), `${STREAM}?t=5`);
  assert.equal(freshStreamUrl(`${STREAM}?a=1&t=4`, 6), `${STREAM}?a=1&t=6`);
});

test('los reintentos se espacian y en algún momento terminan', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 7].map(retryDelay), [2000, 4000, 8000, 15000, 15000, 15000]);
  assert.equal(retryDelay(8), null);
});

test('lee un tema de la programación automática', () => {
  const now = normalizeNowPlaying({
    live: { is_live: false, streamer_name: '' },
    now_playing: { song: { title: ' Zamba ', artist: 'Grupo Local', text: 'Grupo Local - Zamba', art: 'https://radio.example.com/a.jpg' } },
  });
  assert.deepEqual(now, {
    isLive: false, streamerName: '', title: 'Zamba', artist: 'Grupo Local', artUrl: 'https://radio.example.com/a.jpg',
  });
  assert.deepEqual(radioLabels(now, 'Radio'), { title: 'Zamba', detail: 'Grupo Local' });
});

test('en vivo muestra a quien conduce', () => {
  const now = normalizeNowPlaying({
    live: { is_live: true, streamer_name: 'Ana' }, now_playing: { streamer: 'Ana', song: { title: 'La mañana' } },
  });
  assert.equal(now.isLive, true);
  assert.deepEqual(radioLabels(now, 'Radio'), { title: 'Ana', detail: 'La mañana' });
  const anonymous = normalizeNowPlaying({ live: { is_live: true }, now_playing: null });
  assert.deepEqual(radioLabels(anonymous, 'Radio'), { title: 'Radio', detail: '' });
});

test('en vivo no muestra el tema viejo de la playlist', () => {
  const now = normalizeNowPlaying({
    live: { is_live: true, streamer_name: 'Ana' },
    now_playing: { streamer: '', playlist: 'default', song: { title: 'Zamba', artist: 'Grupo Local', text: 'Grupo Local - Zamba' } },
  });
  assert.deepEqual(radioLabels(now, 'Radio'), { title: 'Ana', detail: '' });
});

test('sin música cargada muestra el nombre de la radio, no "Station Offline"', () => {
  const now = normalizeNowPlaying({
    is_online: false, live: { is_live: false }, now_playing: { song: { title: 'Station Offline', text: 'Station Offline', artist: '' } },
  });
  assert.deepEqual(radioLabels(now, 'Radio'), { title: 'Radio', detail: '' });
});

test('una respuesta incompleta o rota no rompe el reproductor', () => {
  for (const broken of [null, undefined, '', 'error', [], {}, { message: 'not found' }]) {
    assert.equal(normalizeNowPlaying(broken), null);
  }
  const partial = normalizeNowPlaying({ now_playing: { song: { text: 'Solo texto', title: 7, art: 'x' } } });
  assert.deepEqual(partial, { isLive: false, streamerName: '', title: 'Solo texto', artist: '', artUrl: '' });
  assert.deepEqual(radioLabels(null, 'Radio'), { title: 'Radio', detail: '' });
});
