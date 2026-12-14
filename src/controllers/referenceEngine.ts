import Point from 'ergogen/src/point.js'
import anchor from 'ergogen/src/anchor.js'
import assertion from 'ergogen/src/assert.js'
import filter from 'ergogen/src/filter.js'
import type { Operation, ReferenceStep } from '../models/references'
import type { Path } from '../models/tree'
import type { Pose } from '../models/points'
import { rotation } from '../models/points'
import { shapeUnits } from './placementPreviewEngine'
import { skippedReference, type StockPoint } from './pointsEngine'

type Data = Record<string, unknown>
type Context = {
  points: Record<string, Point>
  units: Record<string, number>
  owner: Path
  angle: number
  mirror?: boolean
  missing?: (name: string) => Point
}
type Trace = { end: Point; steps: ReferenceStep[] }

function data(value: unknown): Data {
  return value && typeof value === 'object' ? value as Data : {}
}

function pose(point: Pose, angle: number): Pose {
  return { ...rotation(point, angle), r: point.r + angle }
}

function describe(value: unknown): string {
  if (Array.isArray(value)) return value.map(describe).join(', ')
  if (typeof value === 'object') return 'target'
  return String(value)
}

function step(ctx: Context, field: Path, operation: Operation, value: unknown, start: Pose, end: Pose, toward?: Pose): ReferenceStep {
  return {
    owner: ctx.owner, field, operation, value: describe(value),
    start: pose(start, ctx.angle), end: pose(end, ctx.angle),
    toward: toward && pose(toward, ctx.angle),
  }
}

function resolve(ctx: Context, raw: unknown, start: Point) {
  if (typeof raw === 'string' && ctx.missing && !Object.hasOwn(ctx.points, raw))
    ctx.points[raw] = ctx.missing(raw)
  return anchor.parse(structuredClone(raw), 'anchor', ctx.points, start, ctx.mirror)(ctx.units)
}

function base(ctx: Context, raw: Data, field: Path, start: Point, continued: boolean): Trace {
  if (raw.aggregate !== undefined) {
    const { parts, method } = data(raw.aggregate)
    const children = (parts as unknown[] ?? []).map((part, i) =>
      trace(ctx, part, [...field, 'aggregate', 'parts', i], start))
    const end = resolve(ctx, { aggregate: raw.aggregate }, start)
    const steps = children.flatMap(child =>
      [...child.steps, step(ctx, field, 'aggregate', method ?? 'average', child.end, end)])
    return { end, steps }
  }
  if (raw.ref === undefined) return { end: start, steps: [] }
  if (typeof raw.ref !== 'string') return trace(ctx, raw.ref, [...field, 'ref'], start, continued)
  const end = resolve(ctx, raw.ref, start)
  const source = end.meta.mirrored ? pose(end, -2 * ctx.angle) : end
  return { end, steps: [step(ctx, field, 'ref', raw.ref, continued ? start : source, end)] }
}

function target(ctx: Context, value: unknown, field: Path, start: Point) {
  if (assertion.type(value)(ctx.units) !== 'number') return trace(ctx, value, field, start)
}

const operations = ['resist', 'orient', 'shift', 'rotate', 'affect'] as const

function trace(ctx: Context, value: unknown, field: Path, start: Point, continued = false): Trace {
  if (Array.isArray(value)) return value.reduce<Trace>((previous, item, index) => {
    const next = trace(ctx, item, [...field, index], previous.end, continued || index > 0)
    return { steps: previous.steps.concat(next.steps), end: next.end }
  }, { steps: [], end: start })
  const raw: Data = typeof value === 'string' ? { ref: value } : data(value)
  const initial = base(ctx, raw, field, start, continued)
  const prefix: Data = { ref: raw.ref, aggregate: raw.aggregate }
  return operations.reduce<Trace>((previous, operation) => {
    const item = raw[operation]
    if (item === undefined) return previous
    prefix[operation] = item
    const aim = operation === 'orient' || operation === 'rotate'
      ? target(ctx, item, [...field, operation], start) : undefined
    const end = resolve(ctx, prefix, start)
    const current = step(ctx, field, operation, item, previous.end, end, aim?.end)
    return { steps: previous.steps.concat(aim?.steps ?? [], current), end }
  }, initial)
}

function references(steps: ReferenceStep[]) {
  return steps.some(item => item.operation === 'ref') ? steps : []
}

function zoneSteps(ctx: Context, zone: Data) {
  const field = [...ctx.owner, 'anchor']
  const { steps, end } = trace(ctx, zone.anchor, field, new Point())
  if (zone.rotate !== undefined) {
    const angle = assertion.mathnum(zone.rotate)(ctx.units)
    steps.push(step(ctx, ctx.owner, 'zone rotation', zone.rotate, end, pose(end, angle)))
  }
  return references(steps)
}

function mirrorSteps(ctx: Context, value: unknown) {
  const { distance, ...raw } = data(value)
  const field = [...ctx.owner, 'mirror']
  const { steps, end } = trace(ctx, raw, field, new Point())
  if (distance !== undefined) {
    const axis = end.x + assertion.mathnum(distance)(ctx.units) / 2
    steps.push(step(ctx, field, 'distance', distance, end, { x: axis, y: end.y, r: end.r }))
  }
  return references(steps)
}

function safe(build: () => ReferenceStep[]) {
  try {
    return build()
  } catch {
    return []
  }
}

function pointSteps(ctx: Context, config: Data) {
  const angle = assertion.mathnum(config.rotate ?? 0)(ctx.units)
  const points = Object.fromEntries(Object.entries(ctx.points).map(([name, point]) => {
    const stock = point as StockPoint
    return [name, stock.clone().rotate(point.meta.mirrored ? angle : -angle, [0, 0], true)]
  }))
  const missing = (name: string) => skippedReference(config, ctx.units, name)
  const zones = Object.entries(data(config.zones)).flatMap(([name, value]) => {
    const zone = data(value)
    const local = { ...ctx, points, missing, owner: ['points', 'zones', name], angle }
    return [...safe(() => zoneSteps(local, zone)), ...safe(() => mirrorSteps(local, zone.mirror))]
  })
  return zones.concat(safe(() => mirrorSteps(ctx, config.mirror)))
}

function containsAnchor(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsAnchor)
  return !!value && typeof value === 'object'
}

function hasReference(value: unknown): boolean {
  if (!value) return false
  if (typeof value === 'string') return true
  if (Array.isArray(value)) return value.some(hasReference)
  const { ref, aggregate, orient, rotate } = data(value)
  return ref !== undefined || aggregate !== undefined || [orient, rotate].some(hasReference)
}

function placements(ctx: Context, part: Data) {
  const { where, adjust, asym } = part
  const mode = assertion.asym(asym || 'source', 'asym')
  if (containsAnchor(where)) {
    const copies = mode === 'both' ? [false, true] : [mode === 'clone']
    return copies.flatMap(mirror => {
      const placement = trace({ ...ctx, mirror }, where, [...ctx.owner, 'where'], new Point())
      const next = trace(ctx, adjust, [...ctx.owner, 'adjust'], placement.end, true)
      return references(placement.steps.concat(next.steps))
    })
  }
  if (!hasReference(adjust)) return []
  const starts = filter.parse(structuredClone(where), 'where', ctx.points, ctx.units, mode)
  return starts.flatMap(start => references(trace(ctx, adjust, [...ctx.owner, 'adjust'], start, true).steps))
}

function vertices(ctx: Context, part: Data) {
  if (Array.isArray(part.points))
    return references(trace(ctx, part.points, [...ctx.owner, 'points'], new Point()).steps)
  if (!Array.isArray(part.segments)) return []
  const path = part.segments.reduce<Trace>((previous, segment, i) => {
    const field = [...ctx.owner, 'segments', i, 'points']
    const next = trace(ctx, data(segment).points, field, previous.end, i > 0)
    return { steps: previous.steps.concat(next.steps), end: next.end }
  }, { steps: [], end: new Point() })
  return references(path.steps)
}

function partSteps(ctx: Context, parts: unknown) {
  return Object.entries(data(parts)).flatMap(([name, value]) => {
    const owner = [...ctx.owner, Array.isArray(parts) ? Number(name) : name]
    const part = data(value)
    return safe(() => {
      const units = shapeUnits(owner, part, ctx.points as Record<string, StockPoint>, ctx.units)
      const local = { ...ctx, owner, units }
      return [...safe(() => placements(local, part)), ...safe(() => vertices(local, part))]
    })
  })
}

export function referenceSteps(result: { canonical: Data; units: Record<string, number>; points: object }) {
  const { canonical, units } = result
  const ctx: Context = { points: result.points as Context['points'], units, owner: ['points'], angle: 0 }
  const outlines = Object.entries(data(canonical.outlines)).flatMap(([name, parts]) =>
    partSteps({ ...ctx, owner: ['outlines', name] }, parts))
  const pcbs = Object.entries(data(canonical.pcbs)).flatMap(([name, pcb]) =>
    partSteps({ ...ctx, owner: ['pcbs', name, 'footprints'] }, data(pcb).footprints))
  return [...pointSteps(ctx, data(canonical.points)), ...outlines, ...pcbs]
}
