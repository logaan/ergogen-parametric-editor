import anchor from 'ergogen/src/anchor.js'
import assert from 'ergogen/src/assert.js'
import filter from 'ergogen/src/filter.js'
import pcbs from 'ergogen/src/pcbs.js'
import templates from 'ergogen/src/templates/index.js'
import type Point from 'ergogen/src/point.js'
import type { IModel } from 'makerjs'
import {
  componentReference,
  formKey,
  forms,
  type Form,
} from '../models/kicadForms'
import {
  artworkLayers,
  pcbArtworkForms,
  pcbOutput,
  renderKicadArt,
} from '../models/pcbKiCad'
import { expandPcbLayers, type Pcb, type PcbFootprint } from '../models/pcb'

export type EnginePoint = Point

type FootprintConfig = {
  what: string
  params?: object
  adjust?: unknown
  where?: unknown
  asym?: string
}

type BoardConfig = {
  template?: string
  references?: boolean
  footprints?: Record<string, FootprintConfig>
  outlines?: Record<string, { outline: string; layer?: string }>
}

type DebugResult = {
  points: Record<string, EnginePoint>
  canonical: { pcbs?: Record<string, BoardConfig> }
  outlines: Record<string, { yaml: IModel }>
  units: Record<string, number>
  pcbs: Record<string, string>
}

type BoardSource = ReturnType<typeof boardSource>

function uniqueReferences(items: readonly Form[]) {
  const references = new Map<string, number | null>()
  items.forEach((item, index) => {
    const ref = componentReference(item)
    if (ref) references.set(ref, references.has(ref) ? null : index)
  })
  return references
}

function boardSource(text: string) {
  const { items, nameForNet, copper } = pcbOutput(text)
  const lookup = new Map<string, number[]>()
  const references = uniqueReferences(items)
  const unused = new Set(items.keys())
  items.forEach((item, index) => {
    const key = formKey(item)
    const matches = lookup.get(key)
    if (matches) matches.push(index)
    else lookup.set(key, [index])
  })
  lookup.forEach((indices) => indices.reverse())
  function nextExact(item: Form) {
    const matches = lookup.get(formKey(item))
    let index = matches?.pop()
    while (index !== undefined && !unused.has(index)) index = matches?.pop()
    return index
  }
  function take(snippet: string) {
    return pcbArtworkForms(forms(snippet)).flatMap((item) => {
      const index =
        nextExact(item) ?? references.get(componentReference(item) ?? '')
      if (index == null || !unused.delete(index)) return []
      return [items[index]]
    })
  }
  function render(forms: readonly Form[], placement?: EnginePoint) {
    const position = placement ? { x: placement.x, y: -placement.y } : undefined
    return renderKicadArt(forms, position, placement?.r, nameForNet, copper)
  }
  return {
    copper,
    take,
    render,
    remaining: () => render(Array.from(unused, (index) => items[index])),
  }
}

function counter() {
  const components = new Map<string, number>()
  return (name: string) => {
    const index = (components.get(name) ?? 0) + 1
    components.set(name, index)
    return `${name}${index}`
  }
}

function footprintFactory(result: DebugResult, references: boolean) {
  const nets = new Map<string, number>([['', 0]])
  function indexNet(name: string) {
    const previous = nets.get(name)
    if (previous !== undefined) return previous
    const index = nets.size
    nets.set(name, index)
    return index
  }
  return pcbs._footprint(result.points, indexNet, counter(), result.units, {
    references,
  })
}

function groupPoints(
  result: DebugResult,
  group: string,
  config: FootprintConfig,
) {
  try {
    const asym = assert.asym(config.asym || 'source', group)
    return filter.parse(
      structuredClone(config.where),
      group,
      result.points,
      result.units,
      asym,
    )
  } catch {
    return []
  }
}

function placementArt(
  source: BoardSource,
  create: ReturnType<typeof footprintFactory>,
  group: string,
  config: FootprintConfig,
  placement: EnginePoint,
) {
  try {
    const snippet = create(
      { what: config.what, params: config.params },
      group,
      placement,
    )
    return source.render(source.take(snippet), placement)
  } catch {
    return source.render([])
  }
}

function groupGeometry(
  result: DebugResult,
  source: BoardSource,
  create: ReturnType<typeof footprintFactory>,
  group: string,
  config: FootprintConfig,
): PcbFootprint[] {
  return groupPoints(result, group, config).flatMap((point, index) => {
    try {
      const name = point.meta.name
      const pointName =
        typeof name === 'string' && Object.hasOwn(result.points, name)
          ? name
          : undefined
      const placement = anchor.parse(
        structuredClone(config.adjust ?? {}),
        group,
        result.points,
        point.clone(),
      )(result.units)
      return [
        {
          x: placement.x,
          y: placement.y,
          r: placement.r,
          group,
          index,
          what: config.what,
          ...(pointName === undefined ? {} : { pointName }),
          ...placementArt(source, create, group, config, placement),
        },
      ]
    } catch {
      return []
    }
  })
}

function outlineGeometry(
  result: DebugResult,
  config: BoardConfig,
  source: BoardSource,
): Pcb['outlines'] {
  const template = templates[config.template || 'kicad5']
  if (!template?.convert_outline) return []
  return Object.entries(config.outlines ?? {}).flatMap(([name, outline]) => {
    try {
      const model = result.outlines[outline.outline].yaml
      const layer = outline.layer || 'Edge.Cuts'
      const { shapes } = source.render(
        source.take(template.convert_outline!(model, layer)),
      )
      return shapes.length
        ? [{ name, layer, d: shapes.map((shape) => shape.d).join(' '), shapes }]
        : []
    } catch {
      return []
    }
  })
}

function boardGeometry(
  result: DebugResult,
  name: string,
  config: BoardConfig,
): Pcb {
  const source = boardSource(result.pcbs[name] ?? '')
  const factory = footprintFactory(result, Boolean(config.references))
  const footprints = Object.entries(config.footprints ?? {}).flatMap(
    ([group, footprint]) =>
      groupGeometry(result, source, factory, group, footprint),
  )
  const outlines = outlineGeometry(result, config, source)
  const artwork = source.remaining()
  const layers = expandPcbLayers(
    [
      ...artworkLayers(artwork),
      ...footprints.flatMap(artworkLayers),
      ...outlines.flatMap(
        (outline) =>
          outline.shapes?.map((shape) => shape.layer) ?? [outline.layer],
      ),
    ],
    source.copper,
  )
  return { name, outlines, footprints, artwork, layers }
}

export function pcbGeometry(debug: unknown): readonly Pcb[] {
  const result = debug as DebugResult | undefined
  if (!result?.canonical?.pcbs) return []
  return Object.entries(result.canonical.pcbs).map(([name, config]) =>
    boardGeometry(result, name, config),
  )
}
