import { referenceSteps } from './referenceEngine'
import { gridSizes, pointAnchors, pointMirrors, pointRotations } from './pointsEngine'
import { shapeGeometry } from './shapesEngine'
import { pcbGeometry } from './pcbEngine'
import engine from './stockEngine'
import maker from 'makerjs'
import { keyLegend, type Key } from '../models/design'
import { explicitKeyName, keycapDimensions } from '../models/keycapDimensions'
import { keyLabels, pointNetLabels } from '../models/keyLabels'
import type { Pcb } from '../models/pcb'
import { hasPreprocessing } from '../models/preprocess'
import { keycapSizes } from './keycapEngine'

function hasHelperTag(tags: unknown): boolean {
  if (Array.isArray(tags)) return tags.includes('helper')
  if (tags && typeof tags === 'object') return Object.hasOwn(tags, 'helper')
  return tags === 'helper'
}

type Generated = Awaited<ReturnType<typeof engine.process>>

function renderedKeys(result: Generated, pcb: readonly Pcb[]): Key[] {
  const labels = pointNetLabels(result.points).merge(keyLabels(pcb))
  const footprints = keycapSizes(result)
  const points: Key[] = Object.entries(result.points).map(
    ([name, { x, y, r, meta }]) => ({
      name,
      x,
      y,
      r,
      zone: meta.zone.name,
      column: meta.col.name,
      row: meta.row,
      width: meta.width,
      height: meta.height,
      mirrored: !!meta.mirrored,
      ...(hasHelperTag(meta.tags) ? { helper: true } : {}),
    }),
  )
  return points.map((point) => {
    if (point.helper) return point
    const key = { ...point, legend: explicitKeyName(result.canonical, point) ?? labels.get(point.name) ?? keyLegend(point) }
    const footprint = footprints.get(key.name)
    if (!footprint) return key
    const source =
      key.mirrored && result.points[key.name.replace(/^mirror_/, '')]
    const origin = source
      ? {
          ...key,
          zone: source.meta.zone.name,
          column: source.meta.col.name,
          row: source.meta.row,
        }
      : key
    const size = keycapDimensions(result.canonical, origin, footprint)
    return { ...key, ...size }
  })
}

export async function generate(config: object) {
  const result = await engine.process(config, { debug: true })
  const pcb = pcbGeometry(result)
  const keys = renderedKeys(result, pcb)
  const outlines = Object.entries(result.outlines).map(
    ([name, outline]) =>
      [
        name,
        String(maker.exporter.toSVGPathData(outline.yaml, false, [0, 0])),
      ] as [string, string],
  )
  return {
    keys,
    units: result.units,
    canonical: hasPreprocessing(config) ? result.canonical : undefined,
    construction: referenceSteps(result),
    gridEntries: gridSizes(result),
    anchors: pointAnchors(result),
    mirrors: pointMirrors(result),
    rotations: pointRotations(result),
    shapes: shapeGeometry(result),
    pcb,
    outlines,
    pcbs: Object.keys(result.pcbs),
    cases: Object.keys(result.cases),
  }
}

export type Result = Awaited<ReturnType<typeof generate>>
