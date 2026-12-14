import anchor from 'ergogen/src/anchor.js'
import assert from 'ergogen/src/assert.js'
import filter from 'ergogen/src/filter.js'
import pcbs from 'ergogen/src/pcbs.js'
import type Point from 'ergogen/src/point.js'
import maker from 'makerjs'
import type { Pcb, PcbFootprint } from '../models/pcb'
import { footprintArt } from '../models/pcbKiCad'

export type EnginePoint = Point

type FootprintConfig = {
  what: string
  params?: object
  adjust?: unknown
  where?: unknown
  asym?: string
}

type BoardConfig = {
  references?: boolean
  footprints?: Record<string, FootprintConfig>
  outlines?: Record<string, { outline: string, layer?: string }>
}

type DebugResult = {
  points: Record<string, EnginePoint>
  canonical: { pcbs?: Record<string, BoardConfig> }
  outlines: Record<string, { yaml: maker.IModel }>
  units: Record<string, number>
}

type Factory = ReturnType<typeof pcbs._footprint>

function factory(result: DebugResult, references: boolean): Factory {
  const nets = new Map<string, number>([['', 0]])
  const components = new Map<string, number>()
  const indexNet = (name: string) => {
    if (!nets.has(name)) nets.set(name, nets.size)
    return nets.get(name) ?? 0
  }
  const indexComponent = (name: string) => {
    const index = (components.get(name) ?? 0) + 1
    components.set(name, index)
    return `${name}${index}`
  }
  return pcbs._footprint(result.points, indexNet, indexComponent, result.units, { references })
}

function generateArt(create: Factory, group: string, config: FootprintConfig, placement: EnginePoint) {
  try {
    const text = create({ what: config.what, params: config.params }, group, placement)
    return footprintArt(text, { x: placement.x, y: -placement.y }, placement.r)
  } catch {
    return { shapes: [], pads: [], texts: [] }
  }
}

function groupGeometry(result: DebugResult, create: Factory, group: string, config: FootprintConfig): PcbFootprint[] {
  try {
    const asym = assert.asym(config.asym || 'source', group)
    const base = filter.parse(structuredClone(config.where), group, result.points, result.units, asym)
    return base.map((point, index) => {
      const placement = anchor.parse(structuredClone(config.adjust ?? {}), group, result.points, point.clone())(result.units)
      return {
        x: placement.x, y: placement.y, r: placement.r, group, index, what: config.what,
        ...generateArt(create, group, config, placement),
      }
    })
  } catch {
    return []
  }
}

function outlineGeometry(result: DebugResult, name: string, outline: { outline: string, layer?: string }) {
  try {
    const model = result.outlines[outline.outline].yaml
    const d = String(maker.exporter.toSVGPathData(model, false, [0, 0]))
    return [{ name, d, layer: outline.layer ?? 'Edge.Cuts' }]
  } catch {
    return []
  }
}

export function pcbGeometry(debug: unknown): readonly Pcb[] {
  const result = debug as DebugResult | undefined
  if (!result?.canonical?.pcbs) return []
  return Object.entries(result.canonical.pcbs).map(([name, config]) => {
    const create = factory(result, Boolean(config.references))
    return {
      name,
      outlines: Object.entries(config.outlines ?? {}).flatMap(([key, outline]) => outlineGeometry(result, key, outline)),
      footprints: Object.entries(config.footprints ?? {}).flatMap(([group, footprint]) => groupGeometry(result, create, group, footprint)),
    }
  })
}
