import { hasExecutableCode } from '../models/imports'
import type { EngineFailure, EngineRequest } from './engineRequests'
import { isolatedWorker } from './sandbox'

function runStandard<Reply>(
  request: EngineRequest,
  create: () => Worker,
  receive: (reply: Reply | EngineFailure) => void,
) {
  const worker = create()
  worker.onmessage = ({ data }: MessageEvent<Reply | EngineFailure>) => receive(data)
  worker.onerror = (event) => receive({ error: event.message || 'Unable to start Ergogen.' })
  worker.postMessage(request)
  return () => worker.terminate()
}

export function runEngine<Reply>(
  request: EngineRequest,
  create: () => Worker,
  receive: (reply: Reply | EngineFailure) => void,
  timeout: string,
) {
  const source = request.kind === 'render' ? request.input.source : undefined
  const isolated = hasExecutableCode(source, request.input.assets)
  let active = true
  let stopWorker: (() => void) | undefined
  const timer = setTimeout(() => finish({ error: timeout }), isolated ? 12000 : 20000)
  function stop() {
    active = false
    clearTimeout(timer)
    stopWorker?.()
  }
  function finish(reply: Reply | EngineFailure) {
    if (!active) return
    stop()
    receive(reply)
  }
  try {
    stopWorker = isolated
      ? isolatedWorker(request, finish)
      : runStandard(request, create, finish)
  } catch {
    finish({ error: 'Unable to start Ergogen.' })
  }
  return stop
}
