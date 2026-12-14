import maker, { type IMeasure, type IModel } from 'makerjs'
import Point from 'ergogen/src/point.js'
import anchors from 'ergogen/src/anchor.js'
import filters from 'ergogen/src/filter.js'
import assertions from 'ergogen/src/assert.js'
import stockOutlines from 'ergogen/src/outlines.js'
import type {
  CasePart,
  CaseProfile,
  OutlineInstance,
  OutlinePart,
  Pose,
  ShapeGeometry,
  Triplet,
} from '../models/shapes'
import { caseFrame } from '../models/shapesCase'
import type { Path } from '../models/tree'
import type { Frame } from '../models/transform'
import { pathControl, type PathSegment, type SegmentKind } from '../models/outlinePath'

const { parse: anchor } = anchors
const { parse: filter } = filters
const { asym: asymmetry, mathnum, trbl } = assertions
const { _whats: stockShapes } = stockOutlines

type Units = Record<string, number>
type Points = Record<string, Point>
type Data = Record<string, unknown>
type Models = Record<string, IModel>
type DebugResult = {
  canonical?: Data
  points?: object
  units?: Units
  outlines: Record<string, { yaml: IModel }>
}
type Context = Readonly<{ points: Points; units: Units; outlines: Models }>

const blank = { x: 0, y: 0, width: 0, height: 0 }
const operations: Record<string, string> = {
  '+': 'add',
  '-': 'subtract',
  '~': 'intersect',
  '^': 'stack',
}

function data(value: unknown): Data {
  return (value as Data) ?? {}
}

function partEntries(group: unknown) {
  if (Array.isArray(group))
    return group.map((part, index) => [index, part] as const)
  return Object.entries(data(group))
}

function partData(input: unknown, cases?: ReadonlySet<string>): Data {
  if (typeof input !== 'string') return structuredClone(data(input))
  const operation = operations[input[0]]
  const name = operation ? input.slice(1) : input
  return {
    name,
    operation: operation ?? 'add',
    what: cases?.has(name) ? 'case' : 'outline',
  }
}

function frameOf(model: IModel): Frame {
  const bounds = maker.measure.modelExtents(model)
  if (!bounds) return blank
  return {
    x: bounds.center[0],
    y: bounds.center[1],
    width: bounds.width,
    height: bounds.height,
  }
}

function poseOf(point: Point): Pose {
  return { x: point.x, y: point.y, r: point.r, mirrored: !!point.meta.mirrored }
}

function profileOf(model: IModel) {
  return String(maker.exporter.toSVGPathData(model, false, [0, 0]))
}

function resolvedVertices(
  raw: unknown,
  what: string,
  name: string,
  context: Context,
  pose: Point,
  units: Units,
) {
  if (what !== 'polygon' && what !== 'hull') return []
  let previous = new Point(0, 0, 0, pose.meta)
  return (raw as unknown[]).map((value, index) => {
    previous = anchor(
      value,
      `${name}.points.${index}`,
      context.points,
      previous,
    )(units)
    return poseOf(previous)
  })
}

function resolvedPath(raw: unknown, context: Context, pose: Point, units: Units, name: string) {
  const parts = raw as readonly { type: SegmentKind; points: readonly unknown[] }[]
  let previous = new Point(0, 0, 0, pose.meta)
  const pathSegments: PathSegment<Pose>[] = parts.map((segment, i) => ({
    kind: segment.type,
    points: segment.points.map((value, j) => {
      previous = anchor(value, `${name}.segments.${i}.points.${j}`, context.points, previous)(units)
      return poseOf(previous)
    }),
  }))
  const pathControls = pathSegments.flatMap(({ kind, points }, i) =>
    points.map((_, j) => pathControl(i, j, kind, points.length)),
  )
  return { pathSegments, pathControls }
}

function scaleOf(raw: unknown, units: Units) {
  try {
    const scale = mathnum(raw || 1)(units)
    return Number.isFinite(scale) && scale !== 0 ? scale : 1
  } catch {
    return 1
  }
}

function addBinding(
  model: IModel,
  bounds: IMeasure,
  pose: Point,
  units: Units,
) {
  const [top, right, bottom, left] = trbl(pose.meta.bind || 0, 'bind')(units)
  const sides = pose.meta.mirrored
    ? [top, left, bottom, right]
    : [top, right, bottom, left]
  const high = [
    Math.max(bounds.high[0], 0) + Math.max(0, sides[1]),
    Math.max(bounds.high[1], 0) + Math.max(0, sides[0]),
  ]
  const low = [
    Math.min(bounds.low[0], 0) - Math.max(0, sides[3]),
    Math.min(bounds.low[1], 0) - Math.max(0, sides[2]),
  ]
  const quadrants = [
    [0, 0, high[0], high[1]],
    [0, low[1], high[0], 0],
    [low[0], low[1], 0, 0],
    [low[0], 0, 0, high[1]],
  ]
  return quadrants.reduce((result, [x, y, right, top], index) => {
    if (!sides[index] && !sides[(index + 1) % sides.length]) return result
    const quadrant = maker.model.move(
      new maker.models.Rectangle(right - x, top - y),
      [x, y],
    )
    return maker.model.combineUnion(result, quadrant)
  }, model)
}

function outlinePart(
  path: Path,
  raw: Data,
  context: Context,
  scale: number,
): OutlinePart {
  const {
    what = 'outline',
    operation = 'add',
    bound,
    asym,
    where,
    adjust,
    fillet,
    expand,
    joints,
    scale: current,
    ...parameters
  } = raw
  const name = path.join('.')
  const kind = String(what)
  const empty = {
    path,
    kind,
    operation: String(operation),
    scale,
    parameters: raw,
    instances: [],
  }
  try {
    const prototype = stockShapes[kind]
    if (!prototype) return empty
    const { points, units, outlines } = context
    const [makeShape, shapeUnits] = prototype(
      parameters,
      name,
      points,
      outlines,
      units,
    )
    const positions = filter(
      where,
      `${name}.where`,
      points,
      shapeUnits,
      asymmetry(asym || 'source', `${name}.asym`),
    )
    const instances: OutlineInstance[] = positions.flatMap((start) => {
      try {
        const pose = anchor(
          adjust || {},
          `${name}.adjust`,
          points,
          start.clone(),
        )(shapeUnits)
        const [model, bounds] = makeShape(pose)
        const segmented = kind === 'path'
          ? resolvedPath(parameters.segments, context, pose, shapeUnits, name)
          : undefined
        const vertices = segmented?.pathSegments.flatMap(({ points }) => [...points]) ?? resolvedVertices(
          parameters.points,
          kind,
          name,
          context,
          pose,
          shapeUnits,
        )
        const geometry =
          bound && bounds ? addBinding(model, bounds, pose, shapeUnits) : model
        return [
          {
            pose: poseOf(pose),
            profile: profileOf(geometry),
            frame: frameOf(geometry),
            vertices,
            ...segmented,
          },
        ]
      } catch {
        return []
      }
    })
    return { ...empty, instances }
  } catch {
    return empty
  }
}

function outlineParts(canonical: Data, context: Context) {
  return Object.entries(data(canonical.outlines)).flatMap(([name, group]) => {
    const parts = partEntries(group).map(([id, value]) => ({
      id,
      raw: partData(value),
    }))
    let scale = 1
    return parts
      .slice()
      .reverse()
      .map(({ id, raw }) => {
        scale *= scaleOf(raw.scale, context.units)
        return outlinePart(['outlines', name, id], raw, context, scale)
      })
      .reverse()
  })
}

function profile(model: IModel): CaseProfile {
  const chains = maker.model.findChains(model, {
    byLayers: false,
  }) as maker.IChain[]
  const loops = chains
    .filter((chain) => chain.endless)
    .map((chain) =>
      maker.chain
        .toKeyPoints(chain, 2)
        .map((point) => ({ x: point[0], y: point[1] })),
    )
  return { path: profileOf(model), frame: frameOf(model), loops }
}

function tuple(raw: unknown, units: Units): Triplet {
  if (!Array.isArray(raw)) return [0, 0, 0]
  return [
    mathnum(raw[0] ?? 0)(units),
    mathnum(raw[1] ?? 0)(units),
    mathnum(raw[2] ?? 0)(units),
  ]
}

function casePart(
  path: Path,
  raw: Data,
  context: Context,
  parts: readonly CasePart[],
  profiles: Map<string, CaseProfile>,
): CasePart {
  const name = String(raw.name)
  const kind = raw.what === 'case' ? 'case' : 'outline'
  const { units } = context
  const common = {
    path,
    name,
    operation: String(raw.operation || 'add'),
    shift: tuple(raw.shift, units),
    rotate: tuple(raw.rotate, units),
    parameters: raw,
  }
  if (kind === 'case') {
    return {
      ...common,
      kind,
      extrude: 0,
      frame: caseFrame(name, parts) ?? blank,
    }
  }
  const extrude = mathnum(raw.extrude || 1)(units)
  const model = context.outlines[name]
  if (model && !profiles.has(name)) profiles.set(name, profile(model))
  const geometry = profiles.get(name)
  return {
    ...common,
    kind,
    extrude,
    frame: geometry?.frame ?? blank,
    profile: geometry,
  }
}

function caseParts(canonical: Data, context: Context) {
  const parts: CasePart[] = []
  const names = new Set<string>()
  const profiles = new Map<string, CaseProfile>()
  for (const [name, group] of Object.entries(data(canonical.cases))) {
    for (const [id, value] of partEntries(group)) {
      try {
        parts.push(
          casePart(
            ['cases', name, id],
            partData(value, names),
            context,
            parts,
            profiles,
          ),
        )
      } catch {
        continue
      }
    }
    names.add(name)
  }
  return parts
}

export function shapeGeometry(result: DebugResult): ShapeGeometry {
  const context = {
    points: (result.points ?? {}) as Points,
    units: result.units ?? {},
    outlines: Object.fromEntries(
      Object.entries(result.outlines).map(([name, value]) => [
        name,
        value.yaml,
      ]),
    ),
  }
  const canonical = result.canonical ?? {}
  const cases = caseParts(canonical, context)
  return {
    outlines: outlineParts(canonical, context),
    cases,
    caseOutlines: Object.fromEntries(
      cases.filter((part) => part.kind === 'outline')
        .map(({ name }) => [name, context.outlines[name]]),
    ),
  }
}
