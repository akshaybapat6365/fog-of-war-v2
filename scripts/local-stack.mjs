import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { closeSync, openSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.dirname(__dirname)

function resolveRuntimePaths(runtimeDir = process.env.FOG_RUNTIME_DIR || path.join(repoRoot, '.runtime')) {
  const root = path.resolve(runtimeDir)
  return {
    runtimeDir: root,
    logsDir: path.join(root, 'logs'),
    statePath: path.join(root, 'stack.json'),
    apiLogPath: path.join(root, 'logs', 'api.log'),
    uiLogPath: path.join(root, 'logs', 'ui.log'),
  }
}

function buildPorts(env = process.env) {
  return {
    host: env.FOG_SERVER_HOST || '127.0.0.1',
    apiPort: Number(env.FOG_SERVER_PORT || 4602),
    uiPort: Number(env.FOG_VITE_PORT || 4601),
  }
}

async function ensureRuntimeLayout(paths) {
  await mkdir(paths.logsDir, { recursive: true })
}

async function readState(statePath) {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'))
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}

async function writeState(statePath, payload) {
  await writeFile(statePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
}

function isPidAlive(pid) {
  if (!pid) {
    return false
  }

  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function requestJson(url) {
  try {
    const response = await fetch(url)
    const text = await response.text()
    let body = null
    if (text.trim()) {
      try {
        body = JSON.parse(text)
      } catch {
        body = { raw: text }
      }
    }
    return {
      ok: response.ok,
      status: response.status,
      body,
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: { error: error instanceof Error ? error.message : String(error) },
    }
  }
}

function createChild({ name, logPath, script, env }) {
  const fd = openSync(logPath, 'a')
  const child = spawn('npm', ['run', script], {
    cwd: repoRoot,
    detached: true,
    env: {
      ...process.env,
      ...env,
      FORCE_COLOR: '0',
    },
    stdio: ['ignore', fd, fd],
  })
  closeSync(fd)
  child.unref()

  return {
    name,
    pid: child.pid,
    logPath,
    script,
  }
}

async function getLocalStackStatus({ runtimeDir } = {}) {
  const paths = resolveRuntimePaths(runtimeDir)
  const state = await readState(paths.statePath)
  const ports = state?.ports || buildPorts(process.env)
  const apiPid = state?.api?.pid ?? null
  const uiPid = state?.ui?.pid ?? null
  const processes = {
    api: Boolean(apiPid) && isPidAlive(apiPid),
    ui: Boolean(uiPid) && isPidAlive(uiPid),
  }
  const apiRoot = await requestJson(`http://${ports.host}:${ports.apiPort}/`)
  const apiReady = await requestJson(`http://${ports.host}:${ports.apiPort}/api/ready`)
  const apiHealth = await requestJson(`http://${ports.host}:${ports.apiPort}/api/health`)
  const ui = await requestJson(`http://${ports.host}:${ports.uiPort}/`)

  return {
    runtimeDir: paths.runtimeDir,
    state,
    processes,
    endpoints: {
      ui: `http://${ports.host}:${ports.uiPort}`,
      api: `http://${ports.host}:${ports.apiPort}`,
      ready: `http://${ports.host}:${ports.apiPort}/api/ready`,
    },
    checks: {
      ui: { ok: ui.ok, status: ui.status, body: ui.body },
      apiRoot: { ok: apiRoot.ok, status: apiRoot.status, body: apiRoot.body },
      apiReady: { ok: apiReady.ok, status: apiReady.status, body: apiReady.body },
      apiHealth: { ok: apiHealth.ok, status: apiHealth.status, body: apiHealth.body },
    },
    ready: processes.api && processes.ui && ui.ok && apiReady.ok,
  }
}

async function stopLocalStack({ runtimeDir, quiet = false } = {}) {
  const paths = resolveRuntimePaths(runtimeDir)
  const state = await readState(paths.statePath)

  if (state) {
    for (const service of ['ui', 'api']) {
      const pid = state?.[service]?.pid
      if (!isPidAlive(pid)) {
        continue
      }

      for (const signal of ['SIGTERM', 'SIGKILL']) {
        try {
          process.kill(-pid, signal)
          break
        } catch {
          try {
            process.kill(pid, signal)
            break
          } catch {
            continue
          }
        }
      }

      const stopDeadline = Date.now() + 5_000
      while (isPidAlive(pid) && Date.now() < stopDeadline) {
        await sleep(100)
      }
    }
  }

  await rm(paths.statePath, { force: true })
  if (!quiet) {
    console.log(JSON.stringify({ stopped: true, runtimeDir: paths.runtimeDir }, null, 2))
  }
}

async function waitForReady({ runtimeDir, timeoutMs }) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const status = await getLocalStackStatus({ runtimeDir })
    if (status.ready) {
      return status
    }
    await sleep(500)
  }

  return getLocalStackStatus({ runtimeDir })
}

async function startLocalStack({ runtimeDir, timeoutMs = 120_000 } = {}) {
  const paths = resolveRuntimePaths(runtimeDir)
  await ensureRuntimeLayout(paths)
  const ports = buildPorts(process.env)

  const existing = await getLocalStackStatus({ runtimeDir })
  if (existing.ready) {
    return existing
  }

  if (existing.state?.api?.pid || existing.state?.ui?.pid) {
    await stopLocalStack({ runtimeDir, quiet: true })
  }

  const env = {
    FOG_RUNTIME_DIR: paths.runtimeDir,
    FOG_SERVER_HOST: ports.host,
    FOG_SERVER_PORT: String(ports.apiPort),
    FOG_VITE_PORT: String(ports.uiPort),
    FOG_HMR_PORT: String(Number(process.env.FOG_HMR_PORT || 4603)),
  }
  const api = createChild({
    name: 'api',
    logPath: paths.apiLogPath,
    script: 'dev:api',
    env,
  })
  const ui = createChild({
    name: 'ui',
    logPath: paths.uiLogPath,
    script: 'dev:ui',
    env,
  })

  await writeState(paths.statePath, {
    startedAt: new Date().toISOString(),
    runtimeDir: paths.runtimeDir,
    ports,
    api,
    ui,
  })

  const status = await waitForReady({ runtimeDir, timeoutMs })
  if (!status.ready) {
    throw new Error(`Local stack failed readiness check. Inspect logs in ${paths.logsDir}`)
  }

  return status
}

async function printLogs({ runtimeDir } = {}) {
  const paths = resolveRuntimePaths(runtimeDir)
  const output = {}

  for (const [key, logPath] of [
    ['api', paths.apiLogPath],
    ['ui', paths.uiLogPath],
  ]) {
    try {
      const content = await readFile(logPath, 'utf8')
      output[key] = {
        path: logPath,
        tail: content.split('\n').slice(-40).join('\n').trim(),
      }
    } catch (error) {
      output[key] = {
        path: logPath,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  console.log(JSON.stringify(output, null, 2))
}

async function main() {
  const command = process.argv[2] || 'status'

  if (command === 'start') {
    console.log(JSON.stringify(await startLocalStack(), null, 2))
    return
  }

  if (command === 'status') {
    const status = await getLocalStackStatus()
    console.log(JSON.stringify(status, null, 2))
    process.exit(status.ready ? 0 : 1)
  }

  if (command === 'stop') {
    await stopLocalStack()
    return
  }

  if (command === 'logs') {
    await printLogs()
    return
  }

  console.error(`Unknown local stack command: ${command}`)
  process.exit(1)
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) {
  void main()
}

export {
  getLocalStackStatus,
  readState,
  resolveRuntimePaths,
  startLocalStack,
  stopLocalStack,
}
