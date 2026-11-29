import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTrack, streamResponse, upstreamIdFromPublicId } from '../src/normalize.js';
import { TtlCache } from '../src/cache.js';

test('normalizes a track to an opaque stable id', () => {
  const track = normalizeTrack({ upstreamId: '123', title: 'Song', artist: 'Artist', artworkURL: 'https://cdn.example/a.jpg' });
  assert.match(track.id, /^qobuz_[A-Za-z0-9_-]+$/);
  assert.equal(track.title, 'Song');
  assert.equal(upstreamIdFromPublicId(track.id), '123');
});

test('signed IDs reject tampering', () => {
  const id = normalizeTrack({ upstreamId: '123', title: 'Song' }).id;
  assert.equal(upstreamIdFromPublicId(`${id.slice(0, -1)}x`), undefined);
});

test('cache exposes stale values for outage fallback', async () => {
  const cache = new TtlCache<string>(1);
  cache.set('key', 'value');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(cache.get('key'), undefined);
  assert.equal(cache.getStale('key'), 'value');
});

test('drops non-absolute artwork URLs', () => {
  assert.equal(normalizeTrack({ upstreamId: '123', title: 'Song', artworkURL: '/cover.jpg' }).artworkURL, undefined);
});

test('rejects encrypted or non-HTTPS streams', () => {
  assert.throws(() => streamResponse({ url: 'https://cdn.example/a.flac', encrypted: true }, 'LOSSLESS'));
  assert.throws(() => streamResponse({ url: 'http://cdn.example/a.flac' }, 'LOSSLESS'));
});

test('rejects an explicitly marked preview without rejecting short recordings', () => {
  const stream = { url: 'https://cdn.example/track.flac' };
  assert.throws(() => streamResponse({ ...stream, ...{ preview: true } }, 'LOSSLESS'), /preview/);
  assert.throws(() => streamResponse({ ...stream, ...{ preview_url: stream.url } }, 'LOSSLESS'), /preview/);
  assert.equal(streamResponse(stream, 'LOSSLESS').url, stream.url);
});

test('Monochrome refuses unavailable audio before reporting a stream', async (t) => {
  const { MonochromeProvider } = await import('../src/providers/monochrome.js');
  const provider = new MonochromeProvider({
    monochromeBaseUrl: 'https://audio.example',
    requestTimeoutMs: 2_000,
  } as import('../src/config.js').Config);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(String(url), 'https://audio.example/track/123');
    assert.equal(request?.redirect, 'manual');
    assert.equal(new Headers(request?.headers).get('range'), 'bytes=0-0');
    return new Response(null, { status: 403 });
  });
  assert.equal(await provider.getStream('123', 'LOSSLESS', 'auto'), null);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 206 }));
  assert.equal((await provider.getStream('123', 'LOSSLESS', 'auto'))?.url, 'https://audio.example/track/123');
});
