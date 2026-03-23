import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { mkdtemp, rm } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  getLocalStackStatus,
  startLocalStack,
  stopLocalStack,
} from '../../scripts/local-stack.mjs'

describe.sequential('local stack supervisor', () => {
  it(
    'starts the localhost stack, reports readiness, and shuts it down cleanly',
    async () => {
      const runtimeDir = await mkdtemp(path.join(os.tmpdir(), 'fog-of-war-local-'))
      const originalEnv = {
        FOG_RUNTIME_DIR: process.env.FOG_RUNTIME_DIR,
        FOG_SERVER_HOST: process.env.FOG_SERVER_HOST,
        FOG_SERVER_PORT: process.env.FOG_SERVER_PORT,
        FOG_VITE_PORT: process.env.FOG_VITE_PORT,
        FOG_HMR_PORT: process.env.FOG_HMR_PORT,
      }

      process.env.FOG_RUNTIME_DIR = runtimeDir
      process.env.FOG_SERVER_HOST = '127.0.0.1'
      process.env.FOG_SERVER_PORT = '5612'
      process.env.FOG_VITE_PORT = '5611'
      process.env.FOG_HMR_PORT = '5613'

      try {
        const started = await startLocalStack({ runtimeDir, timeoutMs: 120_000 })
        expect(started.ready).toBe(true)
        expect(started.processes.api).toBe(true)
        expect(started.processes.ui).toBe(true)
        expect(started.checks.ui.status).toBe(200)
        expect(started.checks.apiReady.status).toBe(200)

        const status = await getLocalStackStatus({ runtimeDir })
        expect(status.ready).toBe(true)
        expect(status.checks.apiRoot.body.service).toBe('fog-of-war-v2-api')

        await stopLocalStack({ runtimeDir, quiet: true })

        const stopped = await getLocalStackStatus({ runtimeDir })
        expect(stopped.ready).toBe(false)
      } finally {
        await stopLocalStack({ runtimeDir, quiet: true })
        await rm(runtimeDir, { recursive: true, force: true })

        for (const [key, value] of Object.entries(originalEnv)) {
          if (value === undefined) {
            delete process.env[key]
          } else {
            process.env[key] = value
          }
        }
      }
    },
    180_000,
  )
})
