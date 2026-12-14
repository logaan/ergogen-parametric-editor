import { List } from 'immutable'
import type { ChangeEvent, Dispatch, MouseEvent, SetStateAction } from 'react'
import type { Config } from '../models/design'
import {
  artifactName,
  artifactPath,
  contentTypes,
  initialOutputs,
  visibleArtifacts,
  type Outputs,
} from '../models/outputs'
import { downloadText } from './files'
import { assetsFor, type Bundle } from '../models/imports'
import { runEngine } from './runEngine'
import type { OutputsReply } from './engineRequests'

type Update = Dispatch<SetStateAction<Outputs>>
export function loadOutputs(config: Config | null, set: Update, bundle?: Bundle) {
  set(initialOutputs)
  if (!config) return
  return runEngine<OutputsReply>(
    { kind: 'outputs', input: { config: config.toJS(), assets: assetsFor(bundle) } },
    () => new Worker(new URL('./outputs.worker.ts', import.meta.url), { type: 'module' }),
    (reply) => {
      const data = 'error' in reply
        ? { error: reply.error }
        : { artifacts: List(reply.artifacts) }
      set((state) => state.merge({ config, ...data }))
    },
    'Generating files timed out. Check the configuration and any custom JavaScript.',
  )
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
