import { List } from 'immutable'
import type { Dispatch, SetStateAction } from 'react'
import type { MatchPreview, Position, PreviewSource } from '../models/placement'

type Reply = { positions?: Position[]; fields?: string[]; error: string }
export type PreviewState = (MatchPreview & { request: PreviewSource }) | null
export type PreviewUpdate = Dispatch<SetStateAction<PreviewState>>

export function currentMatches(request: PreviewSource | null, state: PreviewState) {
  return state && state.request === request ? state : undefined
}

export function loadPlacementPreview(request: PreviewSource | null, set: PreviewUpdate) {
  if (!request) {
    set(null)
    return
  }
  return schedulePreview(request, set)
}

function schedulePreview(request: PreviewSource, set: PreviewUpdate) {
  let worker: Worker | undefined
  function stop() {
    clearTimeout(delay)
    clearTimeout(timeout)
    worker?.terminate()
  }
  function receive(reply: Reply) {
    stop()
    set({
      request,
      path: request.path,
      positions: List(reply.positions ?? []),
      fields: List(reply.fields ?? []),
      error: reply.error,
    })
  }
  const timeout = setTimeout(() => receive({ error: 'Placement preview took too long.' }), 2500)
  const delay = setTimeout(() => {
    try {
      worker = new Worker(new URL('./placementPreview.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Reply>) => receive(data)
      worker.onerror = () => receive({ error: 'Unable to start the placement preview.' })
      worker.postMessage({ path: request.path, config: request.config.toJS() })
    } catch {
      receive({ error: 'Unable to start the placement preview.' })
    }
  }, 125)
  return stop
}
