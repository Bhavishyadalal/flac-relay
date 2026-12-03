# FLAC Relay

Based on [ReZenOnance by KATx-dev](https://github.com/KATx-dev/ReZenOnance).

> **Multi-provider music addon gateway · Pippo ecosystem**

**FLAC Relay** is a TypeScript/Fastify gateway maintained for Pippo and compatible music players. It searches configured external providers, normalizes recording metadata and resolves playable links. Audio format, resolution and availability depend on the selected authorized source; the service does not guarantee high-resolution output.

1. **Hosted Web Portal & Gateway**: Web player, provider configuration, browser audio tools and personal addon management. Telemetry describes configured sources and recorded measurements, not continuous upstream health.
2. **Self-hosted service**: Node.js/Docker deployment with optional database and authentication configuration.

---

## Features

- **Provider resolution:** concurrent lookups, bounded caching and recording matching; quality and response times depend on upstream availability.
- **Personal addon links:** account-associated links and an optional admin dashboard. Keep personal links private.
- **Browser audio tools:** playback and illustrative diagnostics; they cannot verify physical DAC output, negotiated Bluetooth codec or bit-perfect delivery.
- **Compatibility:** existing Pippo module contract and legacy TV interface.

## Provider architecture

The default multi-provider engine registers Monochrome and Arcod/Instable. Other built-in adapters and administrator-configured compatible sources are available separately. Configured does not mean reachable; the API returns unknown when live status has not been measured. Missing latency is null, not an estimated speed. Source resolution typically returns an external audio URL instead of transferring the full audio file through this service.

Use only sources you are authorized to access. This project is independent of external music providers.

## 📡 API Contract & Endpoints

All manifests declare `"allowDownloads": 1`. Compatible players can save direct audio files when the resolved stream supports file downloads.

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/` | `GET` | Audiophile web portal, link generator, gear diagnostic lab, and player |
| `/tv` | `GET` | Lightweight client for Sony Bravia & legacy Vewd TV browsers |
| `/manifest.json` | `GET` | Universal addon manifest contract (`id: com.bitchord.qobuz`, `allowDownloads: 1`) |
| `/u/:userSlug/manifest.json` | `GET` | Personal addon manifest |
| `/search?q=...&quality=LOSSLESS` | `GET` | Races active lossless backends; returns normalized tracks with signed IDs |
| `/stream/:id?quality=LOSSLESS` | `GET` | Resolves signed opaque track ID to direct playable HTTPS stream URL |
| `/admin` | `GET` | Master Admin Console (user endpoint revocation & provider management) |
| `/api/admin/*` | `POST/GET` | Administrative management APIs (protected by master key) |
| `/api/telemetry` | `GET` | Configured source status and measured latency, when available |
| `/health` | `GET` | Uncached process liveness check returning `{ ok: true }` |

---

## Browser Audio Lab

Browser audio sample-rate and device-label information are indicative only. The browser cannot reliably determine the physical output sample rate, negotiated Bluetooth codec, DAC clock or bit-perfect playback. Existing interface estimates are not laboratory measurements. An Audio Lab UI accuracy review remains open.

## 🚀 Quick Start & Local Development

### Prerequisites
- Node.js 20+ (ESM modules support)
- npm or pnpm

### Setup

```bash
# Clone the repository
git clone https://github.com/Bhavishyadalal/flac-relay.git
cd flac-relay

# Install dependencies
npm install

# Build TypeScript
npm run build

# Run unit & integration test suite
npm test

# Launch development server
npm run dev
```

The service will listen on `http://127.0.0.1:3000`.

---

## ⚙️ Environment Variables

Configure via `.env` or your hosting provider dashboard:

```dotenv
# Server Network Settings
PORT=3000
HOST=0.0.0.0

# Provider Strategy: multi (races Monochrome & Arcod), qobuzdl, or stub
QOBUZ_PROVIDER=multi

# Upstream Endpoints
INSTABLE_BASE_URL=https://arcod.xyz
MONOCHROME_BASE_URL=https://tracks.monochrome.st

# Master Admin Key
ADMIN_PASSWORD=choose-a-unique-admin-password

# Direct OAuth Credentials (No Third-Party Dependencies)
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
DISCORD_CLIENT_ID=your-discord-client-id
DISCORD_CLIENT_SECRET=your-discord-client-secret
APP_BASE_URL=https://your-service.onrender.com

# Database settings (optional; in-memory fallback is not durable)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-supabase-key
DISABLE_SUPABASE=false

# Security & ID Signing Secret
QOBUZ_ID_SECRET=change-me-in-production-to-a-secure-random-string

# Request Timeouts & Cache
REQUEST_TIMEOUT_MS=10000
CACHE_TTL_MS=300000
UPSTREAM_RETRIES=2
```

---

## 📱 Universal App Compatibility

FLAC Relay provides standard addon manifest endpoints compatible with popular audio players:
- **Mochy**
- **Metrofuse**
- **EchoMusic**
- Custom players implementing addon manifest protocols

Users can copy their private addon manifest URL or scan the dynamic QR code directly from the web portal.

---

## 🔑 Authentication & Zero-Friction Access

FLAC Relay supports guest sessions and optional OAuth/account integrations:
1. **Instant Access (Skip Login)**: 1-click guest onboarding. Users can generate, customize, and copy personal addon URLs without signing in or providing an email address.
2. **Direct Google OAuth**: Sign in directly with Google (`/api/auth/google/login`). Uses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Callback: `https://<domain>/api/auth/google/callback`.
3. **Direct Discord OAuth**: Sign in directly with Discord (`/api/auth/discord/login`). Uses `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`. Callback: `https://<domain>/api/auth/discord/callback`.
4. **Resilient Local Storage Fallback**: If Supabase is down, paused, or unreachable, FLAC Relay automatically trips its circuit breaker and runs on autonomous in-memory storage for links and provider settings created in that process.

---

## Security, privacy and persistence

The December 3, 2026 maintenance commit introduced server-side user token expiration, bounded administrative sessions, logout invalidation, login rate limiting, and safer exposure of public Supabase configuration. Administrative sessions expire after seven days and are lost on process restart.

The current web portal no longer collects hardware fingerprints or restores cleared cookies from persistent browser storage. Older client-supplied tracker and fingerprint fields remain supported on the server for compatibility; full retirement and database cleanup have not been completed. Normal first-party cookie behavior remains. Treat account records and personal addon links as private.

Set a strong, stable `QOBUZ_ID_SECRET` and a unique `ADMIN_PASSWORD` in the host's environment. If the signing secret is not configured, the process-generated fallback changes on restart; do not casually rotate a configured secret. Keep privileged Supabase keys on the server. In-memory fallback records and provider changes may disappear on restart and do not guarantee database consistency.

## Deployment and maintenance status

December 3, 2026 source maintenance: [4f24035](https://github.com/Bhavishyadalal/flac-relay/commit/4f240357e49ac6b3f04926eadc1688d55a1a9add). The owner reported a successful Render deployment. Existing module contracts were retained. The service has not been independently playback-tested in this pass. Database consistency, persistent signing configuration verification, complete legacy tracking retirement, and Audio Lab accuracy remain review items.

The existing cron health request checks liveness only; it cannot guarantee uptime or persistence. Keep upstream attribution and authorization requirements intact.

## 📄 License

GPL-3.0 © [KATx-dev](https://github.com/KATx-dev)


