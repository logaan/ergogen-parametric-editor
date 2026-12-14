import { List } from 'immutable'
import type { ChangeEvent, Dispatch, MouseEvent, SetStateAction } from 'react'
import type { Config } from '../models/design'
import {
  artifactName,
  artifactPath,
  contentTypes,
  initialOutputs,
  visibleArtifacts,
  type Artifact,
  type Outputs,
} from '../models/outputs'
import { downloadText } from './files'

type Update = Dispatch<SetStateAction<Outputs>>
type Reply = { artifacts: Artifact[] } | { error: string }

export function loadOutputs(config: Config | null, set: Update) {
  set(initialOutputs)
  if (!config) return
  const finish = (reply: Reply) => {
    const data = 'error' in reply
      ? { error: reply.error }
      : { artifacts: List(reply.artifacts) }
    set((state) => state.merge({ config, ...data }))
  }
  let worker: Worker
  try {
    worker = new Worker(new URL('./outputs.worker.ts', import.meta.url), {
      type: 'module',
    })
  } catch {
    finish({ error: 'Unable to start Ergogen.' })
    return
  }
  function stop() {
    clearTimeout(timer)
    worker.onmessage = null
    worker.onerror = null
    worker.terminate()
  }
  function receive(reply: Reply) {
    stop()
    finish(reply)
  }
  const timer = setTimeout(
    () => receive({ error: 'Generating files timed out. Check the configuration.' }),
    20000,
  )
  worker.onmessage = ({ data }: MessageEvent<Reply>) => receive(data)
  worker.onerror = (event) => receive({ error: event.message || 'Unable to start Ergogen.' })
  worker.postMessage({ config: config.toJS() })
  return stop
}

export function outputHandlers(state: Outputs, set: Update) {
  const artifacts = visibleArtifacts(state)
  return {
    onDebug(event: ChangeEvent<HTMLInputElement>) {
      const debug = event.currentTarget.checked
      set((current) => current.merge({ debug, selected: '' }))
    },
    onInspect(event: MouseEvent<HTMLButtonElement>) {
      const path = event.currentTarget.dataset.path!
      set((current) => current.set('selected', current.selected === path ? '' : path))
    },
    onDownload(event: MouseEvent<HTMLButtonElement>) {
      const path = event.currentTarget.dataset.path
      const artifact = artifacts.find((item) => artifactPath(item) === path)
      if (artifact)
        downloadText(artifactName(artifact), artifact.content, contentTypes[artifact.format])
    },
  }
}
