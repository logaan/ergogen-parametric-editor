import { List, Record } from 'immutable'
import type { Config } from './design'

export type Format = 'dxf' | 'svg' | 'jscad' | 'kicad_pcb' | 'yaml' | 'txt'
export type OutputGroup = 'outlines' | 'cases' | 'pcbs' | 'source' | 'points'

export type Artifact = Readonly<{
  group: OutputGroup
  name: string
  format: Format
  content: string
  debug: boolean
}>

export const sectionNames = {
  outlines: 'Outlines',
  cases: 'Cases',
  pcbs: 'PCBs',
  source: 'Configuration',
  points: 'Points and units',
} satisfies { [Group in OutputGroup]: string }

export const initialOutputs = Record({
  config: null as Config | null,
  artifacts: List<Artifact>(),
  error: '',
  debug: false,
  selected: '',
})()

export type Outputs = typeof initialOutputs

export function outputDisplay(state: Outputs, config: Config | null, pending: boolean) {
  if (config !== null && config === state.config)
    return { status: 'ready', state } as const
  return { status: pending || config ? 'pending' : 'empty', state: initialOutputs } as const
}

export function artifactName(artifact: Artifact) {
  return artifact.name + '.' + artifact.format
}

export function artifactPath(artifact: Artifact) {
  return artifact.group + '/' + artifactName(artifact)
}

export function visibleArtifacts(state: Outputs) {
  return state.artifacts.filter((item) => state.debug || !item.debug)
}

export function inspectable({ format }: Artifact) {
  return ['yaml', 'txt', 'svg'].includes(format)
}

export function artifactLabel(artifact: Artifact) {
  if (artifact.group === 'source')
    return artifact.name === 'raw' ? 'Applied configuration' : 'Canonical configuration'
  if (artifact.group === 'points') {
    if (artifact.name === 'points') return 'Resolved points'
    if (artifact.name === 'units') return 'Resolved units'
    return 'Point layout demo'
  }
  return artifact.name
}

export const contentTypes: { [Extension in Format]: string } = {
  dxf: 'application/dxf',
  svg: 'image/svg+xml',
  jscad: 'text/plain',
  kicad_pcb: 'text/plain',
  yaml: 'application/yaml',
  txt: 'text/plain',
}
