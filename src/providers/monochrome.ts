import type { Config } from '../config.js';
import type { QobuzProvider, QobuzStream, QobuzTrack, Quality } from '../types.js';
import { UpstreamError } from './http.js';

type RecordValue = Record<string, unknown>;

export class MonochromeProvider implements QobuzProvider {
  constructor(private readonly config: Config) {}

  async search(query: string, _quality: Quality, _atmos: string): Promise<QobuzTrack[]> {
    const body = await this.request('/search/tracks', { q: query, limit: '10' });
    const items = isRecord(body) && Array.isArray(body.tracks) ? body.tracks : [];
    return items.filter(isRecord).map(toTrack).filter((track): track is QobuzTrack => track !== null);
  }

  async getStream(trackId: string, _quality: Quality, _atmos: string): Promise<QobuzStream | null> {
    const cleanId = trackId.includes(':') ? trackId.slice(trackId.lastIndexOf(':') + 1) : trackId;
    if (!/^[A-Za-z0-9_-]+$/.test(cleanId)) return null;
    const url = new URL(`/track/${encodeURIComponent(cleanId)}`, this.baseUrl());
    // Probe only the configured origin. Never fetch arbitrary redirect destinations
    // from the server or forward credentials to another host.
    const signal = AbortSignal.timeout(Math.min(this.config.requestTimeoutMs, 2_000));
    let target = url;
    for (let hop = 0; ; hop++) {
      const response = await fetch(target, {
        headers: { range: 'bytes=0-0' },
        redirect: 'manual',
        signal,
      }).catch(() => { throw new UpstreamError(503, 'Audio origin temporarily unavailable'); });
      void response.body?.cancel().catch(() => undefined);
      if ([404, 410].includes(response.status)) return null;
      if ([401, 403].includes(response.status)) {
        throw new UpstreamError(response.status, 'Audio origin denied access');
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || hop >= 3) throw new UpstreamError(502, 'Invalid audio redirect');
        let next: URL;
        try { next = new URL(location, target); }
        catch { throw new UpstreamError(502, 'Invalid audio redirect'); }
        if (next.protocol !== 'https:' || next.username || next.password || next.href === target.href) {
          throw new UpstreamError(502, 'Invalid audio redirect');
        }
        // A valid cross-origin redirect is still unverified by Relay. Preserve the
        // original URL and let the authorized client handle the normal redirect.
        if (next.origin !== url.origin) break;
        target = next;
        continue;
      }
      if (response.status !== 200 && response.status !== 206) {
        throw new UpstreamError(503, 'Audio origin returned HTTP ' + response.status);
      }
      const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (mime && !mime.startsWith('audio/') && !['application/octet-stream', 'application/flac', 'application/x-flac', 'binary/octet-stream'].includes(mime)) {
        throw new UpstreamError(502, 'Audio origin returned a non-audio response');
      }
      if (response.headers.get('content-length') === '0') {
        throw new UpstreamError(502, 'Audio origin returned an empty response');
      }
      if (response.status === 206 && !/^bytes 0-0\/(?:[1-9]\d*|\*)$/i.test(response.headers.get('content-range') ?? '')) {
        throw new UpstreamError(502, 'Audio origin returned an invalid range response');
      }
      break;
    }
    return {
      url: url.toString(),
      format: 'flac', quality: 'LOSSLESS', manifest: 'none', encrypted: false,
    };
  }

  private baseUrl(): string { return this.config.monochromeBaseUrl ?? 'https://tracks.monochrome.st'; }

  private async request(path: string, params: Record<string, string>): Promise<unknown> {
    const url = new URL(path, this.baseUrl());
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    let lastError: unknown;
    const maxAttempts = Math.max(this.config.upstreamRetries ?? 1, 2);
    for (let attempt = 0; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Math.max(this.config.requestTimeoutMs, 10000));
      try {
        const response = await fetch(url, {
          headers: {
            accept: 'application/json, text/plain, */*',
            'accept-language': 'en-US,en;q=0.9',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
            referer: 'https://monochrome.st/',
            origin: 'https://monochrome.st',
          },
          signal: controller.signal,
        });
        if (!response.ok) {
          const detail = await response.text().catch(() => '');
          throw new UpstreamError(response.status >= 500 ? 502 : response.status, `Monochrome returned HTTP ${response.status}: ${detail.slice(0, 100)}`);
        }
        let body: unknown;
        try { body = await response.json(); } catch { throw new UpstreamError(502, 'Monochrome returned invalid JSON'); }
        return body;
      } catch (error) {
        lastError = error;
        if (error instanceof UpstreamError && error.status < 500) throw error;
        if (attempt < maxAttempts) {
          await delay(200 * (2 ** attempt) + Math.floor(Math.random() * 100));
        }
      } finally { clearTimeout(timeout); }
    }
    if (lastError instanceof UpstreamError) throw lastError;
    throw new UpstreamError(502, 'Monochrome request failed');
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function toTrack(raw: RecordValue): QobuzTrack | null {
  const id = raw.id ?? raw.trackId;
  const title = raw.title;
  if ((typeof id !== 'number' && typeof id !== 'string') || typeof title !== 'string' || !title.trim()) return null;
  const artists = Array.isArray(raw.artistNames) ? raw.artistNames.filter((v): v is string => typeof v === 'string') : [];
  const duration = typeof raw.duration === 'number' ? Math.round(raw.duration / 1000) : undefined;
  return {
    upstreamId: String(id), title: title.trim(), artist: artists.join(', ') || undefined,
    artworkURL: typeof raw.artwork === 'string' ? raw.artwork : undefined,
    duration, format: 'flac', audioQuality: 'LOSSLESS',
  };
}

function isRecord(value: unknown): value is RecordValue { return typeof value === 'object' && value !== null; }
