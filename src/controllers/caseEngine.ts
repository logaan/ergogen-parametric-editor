import { CAG } from '@jscad/csg'
import maker, { type IModel } from 'makerjs'
import type { CaseMesh, CaseOperand, CasePreviewResult, CaseSolid } from '../models/caseSolid'
import type { CasePart, Triplet } from '../models/shapes'

type Coordinates = Readonly<{ x: number; y: number; z: number }>
type Polygon = Readonly<{
  vertices: readonly { pos: Coordinates }[]
  plane: { normal: Coordinates }
}>
type Solid = {
  readonly polygons: readonly Polygon[]
  getBounds(): readonly [Coordinates, Coordinates]
  translate(shift: Triplet): Solid
  rotateX(angle: number): Solid
  rotateY(angle: number): Solid
  rotateZ(angle: number): Solid
  union(operand: Solid): Solid
  subtract(operand: Solid): Solid
  intersect(operand: Solid): Solid
}
type Source = { solid: Solid; operand: CaseOperand }

const combine = {
  add: (result: Solid, part: Solid) => result.union(part),
  subtract: (result: Solid, part: Solid) => result.subtract(part),
  intersect: (result: Solid, part: Solid) => result.intersect(part),
}

function unpack({ x, y, z }: Coordinates): Triplet {
  return [x, y, z]
}

function mesh(solid: Solid): CaseMesh {
  const [low, high] = solid.getBounds()
  const vertices = solid.polygons.flatMap(({ vertices, plane }) => {
    const normal = unpack(plane.normal)
    const first = unpack(vertices[0].pos)
    return vertices.slice(2).flatMap(({ pos }, index) => [
      ...first, ...normal,
      ...unpack(vertices[index + 1].pos), ...normal,
      ...unpack(pos), ...normal,
    ])
  })
  return { vertices: new Float32Array(vertices), bounds: [unpack(low), unpack(high)] }
}

function transformed({ solid, operand }: Source, part: CasePart) {
  const [x, y] = operand.pivot
  const [rx, ry, rz] = part.rotate
  return solid.translate([-x, -y, 0])
    .rotateX(rx)
    .rotateY(ry)
    .rotateZ(rz)
    .translate([x, y, 0])
    .translate(part.shift)
}

function withMesh(solid: Solid): Source {
  const geometry = mesh(solid)
  const [[x1, y1], [x2, y2]] = geometry.bounds
  return { solid, operand: { mesh: geometry, pivot: [(x1 + x2) / 2, (y1 + y2) / 2, 0] } }
}

function extruded(outline: IModel, extrude: number) {
  const solid = maker.exporter.toJscadCSG(CAG, outline, {
    extrude,
    maxArcFacet: 0.75,
  }) as unknown as Solid
  return withMesh(solid)
}

export function buildCasePreview(
  name: string,
  parts: readonly CasePart[],
  outlines: Readonly<Record<string, IModel>>,
): CasePreviewResult {
  const sources = new Map<string, Source>()
  const operands = new Map<string, Source>()
  const grouped = new Map<string, CasePart[]>()
  for (const part of parts) {
    const name = String(part.path[1])
    const group = grouped.get(name) ?? []
    group.push(part)
    grouped.set(name, group)
  }
  const editable = new Map<CasePart, CaseOperand>()

  function source(part: CasePart) {
    if (part.kind === 'case') {
      const result = sources.get(part.name)
      if (!result) build(part.name)
      const referenced = sources.get(part.name)
      if (!referenced) throw Error(`Unable to render case reference “${part.name}”.`)
      return referenced
    }
    const key = JSON.stringify([part.name, part.extrude])
    const result = operands.get(key) ?? extruded(outlines[part.name], part.extrude)
    operands.set(key, result)
    return result
  }

  function build(name: string): CaseSolid {
    const group = grouped.get(name) ?? []
    try {
      const result = group.reduce((previous, part) => {
        const base = source(part)
        editable.set(part, base.operand)
        const next = transformed(base, part)
        const operation = combine[part.operation as keyof typeof combine]
        return previous ? operation(previous, next) : next
      }, undefined as Solid | undefined)
      if (!result) return { name }
      const final = withMesh(result)
      sources.set(name, final)
      return { name, mesh: final.operand.mesh }
    } catch (error) {
      return { name, error: String(error) }
    }
  }

  return {
    solid: build(name),
    operands: Array.from(editable, ([part, operand]) => [part.path, operand] as const)
      .filter(([path]) => path[1] === name),
  }
}
