import { beforeAll, describe, expect, it } from 'vitest'
import { buildCasePreview } from '../src/controllers/caseEngine'
import { generate, type Result } from '../src/controllers/engine'
import type { CaseMesh } from '../src/models/caseSolid'
import { read } from '../src/models/design'
import { editCaseAxis } from '../src/models/shapesCase'

const design = read(`
points:
  zones:
    example:
outlines:
  box:
    - what: rectangle
      where: true
      size: [10, 8]
  hole:
    - what: rectangle
      where: true
      size: [2, 4]
cases:
  body:
    - what: outline
      name: box
      extrude: 6
      operation: subtract
    - what: outline
      name: hole
      extrude: 4
      shift: [0, 0, 4]
      operation: subtract
  overlap:
    - what: outline
      name: box
      extrude: 6
    - what: outline
      name: box
      extrude: 6
      shift: [4, 0, 0]
  clipping:
    - overlap
    - what: outline
      name: box
      extrude: 3
      shift: [9, 0, 3]
      operation: intersect
  rotated:
    - what: case
      name: clipping
      rotate: [90, 0, 90]
      shift: [2, 3, 4]
  empty:
    - clipping
    - what: outline
      name: box
      shift: [100, 100, 0]
      operation: intersect
`)

function volume({ vertices }: CaseMesh) {
  let sum = 0
  for (let start = 0; start < vertices.length; start += 18) {
    const [ax, ay, az] = vertices.slice(start, start + 3)
    const [bx, by, bz] = vertices.slice(start + 6, start + 9)
    const [cx, cy, cz] = vertices.slice(start + 12, start + 15)
    sum += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
  }
  return sum / 6
}

describe('case solid preview', () => {
  let shapes: Result['shapes']

  beforeAll(async () => {
    shapes = (await generate(design.toJS())).shapes
  })

  function preview(name: string) {
    return buildCasePreview(name, shapes.cases, shapes.caseOutlines!)
  }

  it('subtracts only the Z overlap and removes overlap from added parts', () => {
    expect(volume(preview('body').solid.mesh!)).toBeCloseTo(464)
    expect(volume(preview('overlap').solid.mesh!)).toBeCloseTo(672)
  })

  it('intersects a nested union before rotating it around its own XY center', () => {
    const clipping = preview('clipping').solid.mesh!
    expect(volume(clipping)).toBeCloseTo(120)
    expect(clipping.bounds).toEqual([[4, -4, 3], [9, 4, 6]])

    const rotated = preview('rotated')
    expect(rotated.operands[0][1].pivot).toEqual([6.5, 0, 0])
    expect(volume(rotated.solid.mesh!)).toBeCloseTo(120)
    expect(rotated.solid.mesh!.bounds[0]).toEqual([
      expect.closeTo(11.5), expect.closeTo(0.5), expect.closeTo(0),
    ])
    expect(rotated.solid.mesh!.bounds[1]).toEqual([
      expect.closeTo(14.5), expect.closeTo(5.5), expect.closeTo(8),
    ])
  })

  it('updates just the edited XYZ coordinate and retains unit expressions', async () => {
    const part = shapes.cases.find(({ path }) => path[1] === 'rotated')!
    const source = design.setIn([...part.path, 'shift', 2], '2 * 2')
    const config = editCaseAxis(source, part, 'shift', 2, 3)
    expect(config.getIn([...part.path, 'shift', 2])).toBe('(2 * 2) + (3)')
    const result = await generate(config.toJS())
    expect(result.shapes.cases.find(({ path }) => path[1] === 'rotated')?.shift).toEqual([2, 3, 7])
  })

  it('represents a disjoint intersection as empty', () => {
    expect(preview('empty').solid.mesh?.vertices.length).toBe(0)
  })
})
