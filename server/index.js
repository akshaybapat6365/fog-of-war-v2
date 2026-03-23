import http from 'node:http'
import { pathToFileURL } from 'node:url'
import { loadRuntimeConfig } from './config.js'
import { TelemetryRuntime } from './runtime.js'

export function createApiServer({
  config = loadRuntimeConfig(),
  fetchImpl = globalThis.fetch,
  nowImpl = Date.now,
} = {}) {
  const runtime = new TelemetryRuntime(config, { fetchImpl, nowImpl })
  runtime.start()

  const server = http.createServer((request, response) => {
    void handleRequest(request, response, runtime)
  })

  return {
    config,
    runtime,
    server,
    listen: (port = config.port, host = config.host) =>
      new Promise((resolve, reject) => {
        const onError = (error) => reject(error)
        server.once('error', onError)
        server.listen(port, host, () => {
          server.off('error', onError)
          resolve(server.address())
        })
      }),
    close: () =>
      new Promise((resolve, reject) => {
        runtime.stop()
        server.closeAllConnections?.()
        server.closeIdleConnections?.()
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  }
}

async function handleRequest(request, response, runtime) {
  const url = new URL(request.url || '/', 'http://127.0.0.1')
  setCorsHeaders(response)

  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }

  if (url.pathname === '/') {
    sendJson(response, 200, buildRootStatus(runtime))
    return
  }

  if (url.pathname === '/api/health') {
    sendJson(response, 200, runtime.snapshot().health)
    return
  }

  if (url.pathname === '/api/ready') {
    const readiness = runtime.getReadiness()
    sendJson(
      response,
      readiness.ready ? 200 : 503,
      {
        status: readiness.ready ? 'ready' : 'booting',
        message: readiness.ready
          ? 'Initial source sweep completed.'
          : `Waiting for ${readiness.pendingSourceCount} source lane(s) to finish their first poll.`,
        runtime: readiness,
      },
    )
    return
  }

  if (url.pathname === '/api/snapshot') {
    sendJson(response, 200, runtime.snapshot())
    return
  }

  if (url.pathname === '/api/sources') {
    sendJson(response, 200, { generatedAt: new Date().toISOString(), sources: runtime.getSources() })
    return
  }

  if (url.pathname === '/api/signals') {
    const domain = url.searchParams.get('domain') || 'all'
    sendJson(response, 200, {
      generatedAt: new Date().toISOString(),
      domain,
      signals: runtime.getSignals({ domain }),
    })
    return
  }

  if (url.pathname.startsWith('/api/sources/') && request.method === 'POST') {
    const [, , , sourceId, action] = url.pathname.split('/')
    if (action === 'poll') {
      try {
        const source = await runtime.pollSource(sourceId, { reason: 'manual' })
        sendJson(response, 200, {
          source,
          snapshot: runtime.snapshot(),
        })
      } catch (error) {
        sendJson(response, 502, { error: error instanceof Error ? error.message : String(error) })
      }
      return
    }
  }

  if (url.pathname === '/events') {
    handleEventStream(request, response, runtime)
    return
  }

  sendJson(response, 404, { error: 'Not found' })
}

function handleEventStream(request, response, runtime) {
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  response.write(`retry: 5000\n\n`)
  response.write(serializeEvent('snapshot', runtime.snapshot()))

  const unsubscribe = runtime.subscribe((event) => {
    response.write(serializeEvent(event.type, event))
  })

  const heartbeat = setInterval(() => {
    response.write(serializeEvent('heartbeat', { generatedAt: new Date().toISOString() }))
  }, 15_000)

  request.on('close', () => {
    clearInterval(heartbeat)
    unsubscribe()
    response.end()
  })
}

function serializeEvent(type, payload) {
  return `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`
}

function setCorsHeaders(response) {
  response.setHeader('Access-Control-Allow-Origin', '*')
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept')
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(`${JSON.stringify(body, null, 2)}\n`)
}

function buildRootStatus(runtime) {
  const readiness = runtime.getReadiness()
  return {
    service: 'fog-of-war-v2-api',
    status: readiness.ready ? 'ready' : 'booting',
    runtime: readiness,
    endpoints: {
      health: '/api/health',
      ready: '/api/ready',
      snapshot: '/api/snapshot',
      sources: '/api/sources',
      events: '/events',
    },
  }
}

async function main() {
  const api = createApiServer()
  await api.listen()
  const address = api.server.address()
  const port = typeof address === 'object' && address ? address.port : api.config.port
  console.log(`api listening on http://${api.config.host}:${port}`)

  const shutdown = async () => {
    await api.close()
    process.exit(0)
  }

  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  void main()
}
