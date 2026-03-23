import { createSourceCatalog } from './sources.js'

const DEFAULTS = {
  host: '127.0.0.1',
  port: 4602,
  vitePort: 4601,
  hmrPort: 4603,
  cacheLimit: 420,
  replayLimit: 120,
}

export function loadRuntimeConfig({ env = process.env } = {}) {
  return {
    host: env.FOG_SERVER_HOST || DEFAULTS.host,
    port: toInteger(env.FOG_SERVER_PORT, DEFAULTS.port),
    vitePort: toInteger(env.FOG_VITE_PORT, DEFAULTS.vitePort),
    hmrPort: toInteger(env.FOG_HMR_PORT, DEFAULTS.hmrPort),
    cacheLimit: toInteger(env.FOG_CACHE_LIMIT, DEFAULTS.cacheLimit),
    replayLimit: toInteger(env.FOG_SSE_REPLAY_LIMIT, DEFAULTS.replayLimit),
    sources: createSourceCatalog(env),
  }
}

function toInteger(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback
  }

  const parsed = Number.parseInt(String(value), 10)
  return Number.isFinite(parsed) ? parsed : fallback
}
