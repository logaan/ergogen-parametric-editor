import { stringify } from 'yaml'
import engine from './stockEngine'
import type { Artifact, Format, OutputGroup } from '../models/outputs'
import { print } from '../models/design'

type Drawing = Awaited<ReturnType<typeof engine.process>>['demo']

function artifact(
  group: OutputGroup,
  name: string,
  format: Format,
  content: string,
  debug = false,
): Artifact {
  return { group, name, format, content, debug }
}

function yaml(value: unknown) {
  return stringify(value, { indent: 4, lineWidth: 0, aliasDuplicateObjects: false })
}

function drawing(
  group: 'outlines' | 'points',
  name: string,
  value: Drawing,
  debug: boolean,
) {
  return [
    artifact(group, name, 'dxf', value.dxf, debug),
    artifact(group, name, 'svg', value.svg, debug),
    artifact(group, name, 'yaml', yaml(value.yaml), true),
  ]
}

export async function generateOutputs(config: object) {
  const source = print(config)
  const result = await engine.process(config, { debug: true, svg: true })
  const resolved = Object.fromEntries(
    Object.entries(result.points).map(([name, point]) => [name, { ...point }]),
  )
  return [
    artifact('source', 'raw', 'txt', source, true),
    artifact('source', 'canonical', 'yaml', yaml(result.canonical), true),
    artifact('points', 'units', 'yaml', yaml(result.units), true),
    artifact('points', 'points', 'yaml', yaml(resolved), true),
    ...drawing('points', 'demo', result.demo, true),
    ...Object.entries(result.outlines).flatMap(([name, value]) =>
      drawing('outlines', name, value, name.startsWith('_')),
    ),
    ...Object.entries(result.cases).map(([name, value]) =>
      artifact('cases', name, 'jscad', value.jscad, name.startsWith('_')),
    ),
    ...Object.entries(result.pcbs).map(([name, content]) =>
      artifact('pcbs', name, 'kicad_pcb', content, name.startsWith('_')),
    ),
  ]
}
