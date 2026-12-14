import type { Asset, Source } from '../models/imports'
import { generate, type Result } from './engine'
import { constrain } from './constraints'
import { generateOutputs } from './outputEngine'
import { prepareConfig, registerAssets, type Execute } from './engineInputs'
import type { Artifact } from '../models/outputs'

export type Target = Readonly<{ name: string; x: number; y: number; r: number }>
type Render = {
  config: object
  source?: Source
  targets: readonly Target[]
  assets: readonly Asset[]
}
type Export = { config: object; assets: readonly Asset[] }
export type EngineRequest =
  | { kind: 'render'; input: Render }
  | { kind: 'outputs'; input: Export }
export type EngineFailure = { error: string }
export type RenderReply = Result & { corrected?: object; converted?: boolean }
export type OutputsReply = { artifacts: Artifact[] }

export async function renderRequest(input: Render, execute?: Execute): Promise<RenderReply> {
  registerAssets(input.assets, execute)
  const prepared = input.source && prepareConfig(input.source, execute)
  const config = prepared?.config ?? input.config
  const corrected = input.targets.length ? await constrain(config, input.targets) : config
  const result = await generate(corrected)
  return {
    ...result,
    corrected: prepared || config !== corrected ? corrected : undefined,
    converted: prepared?.converted,
  }
}

export async function outputsRequest(input: Export, execute?: Execute): Promise<OutputsReply> {
  registerAssets(input.assets, execute)
  return { artifacts: await generateOutputs(input.config) }
}
