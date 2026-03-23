import { useEffect, useMemo, useState } from 'react'

export function useLiveSnapshot() {
  const [snapshot, setSnapshot] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let eventSource = null

    const loadSnapshot = async () => {
      try {
        const readyResponse = await fetch('/api/ready')
        if (readyResponse.status === 503) {
          const readiness = await readyResponse.json()
          throw new Error(readiness.message || 'Backend is booting the first source sweep.')
        }
        if (!readyResponse.ok) {
          throw new Error(`Ready check failed with ${readyResponse.status}`)
        }

        const response = await fetch('/api/snapshot')
        if (!response.ok) {
          throw new Error(`Snapshot request failed with ${response.status}`)
        }
        const payload = await response.json()
        if (!active) {
          return
        }
        setSnapshot(payload)
        setError(null)
      } catch (loadError) {
        if (!active) {
          return
        }
        setError(formatLoadError(loadError))
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadSnapshot()

    eventSource = new EventSource('/events')
    eventSource.addEventListener('snapshot', (event) => {
      if (!active) {
        return
      }
      setSnapshot(JSON.parse(event.data))
      setLoading(false)
      setError(null)
    })

    const refresh = () => {
      void loadSnapshot()
    }

    eventSource.addEventListener('signal', refresh)
    eventSource.addEventListener('source-sync', refresh)
    eventSource.addEventListener('source-error', refresh)
    eventSource.addEventListener('runtime-ready', refresh)
    eventSource.onerror = () => {
      if (active) {
        setError('API stream is interrupted on localhost. Check /api/ready or run npm run local:status.')
      }
    }

    return () => {
      active = false
      eventSource?.close()
    }
  }, [])

  return useMemo(
    () => ({
      snapshot,
      loading,
      error,
    }),
    [snapshot, loading, error],
  )
}

function formatLoadError(error) {
  if (error instanceof TypeError) {
    return 'API is unavailable on localhost. Start the stack and wait for /api/ready to report ready.'
  }

  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}
