import { List, OrderedMap, Set } from 'immutable'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { pcbHandlers } from '../src/controllers/pcb'
import { shapeHandlers } from '../src/controllers/shapes'
import { makeTool } from '../src/controllers/tools'
import { read } from '../src/models/design'
import type { Path } from '../src/models/tree'
import { Scene } from '../src/view/Scene'

const config = read(`
points.zones.matrix: {}
outlines:
  plate:
    - {what: rectangle, size: 20, where: true}
    - {what: circle, radius: 2, where: true, operation: subtract}
  spare:
    - {what: circle, radius: 4, where: true}
cases:
  upper:
    - {what: outline, name: plate, extrude: 2}
    - {what: outline, name: spare, extrude: 3}
  lower:
    - {what: outline, name: spare, extrude: 1}
pcbs:
  main:
    template: kicad8
    outlines:
      edge: {outline: plate}
    footprints:
      hole: {what: ceoloide/mounting_hole_npth, where: true}
      spacer: {what: ceoloide/mounting_hole_npth, where: true}
  spare:
    template: kicad8
    footprints:
      hole: {what: ceoloide/mounting_hole_npth, where: true}
`)
const output = await generate(config.toJS())
const board = {
  ...initialEditor.current.board,
  outlines: OrderedMap(output.outlines),
  shapes: output.shapes,
  pcb: output.pcb,
}

function scene(faded: Path[], selection: Path[] = [], handles = false, outlined: Path[] = [], flipped = false) {
  const path = selection.at(-1) ?? []
  const props = {
    config,
    board,
    path,
    tool: makeTool({ path, selection: List(selection) }),
    setTool: () => {},
    choose: () => {},
    commit: () => {},
  }
  return renderToStaticMarkup(createElement(Scene, {
    ...props,
    hidden: Set<string>(),
    faded: Set(faded.map((path) => JSON.stringify(path))),
    outlined: Set(outlined.map((path) => JSON.stringify(path))),
    shapes: shapeHandlers(props),
    pcb: pcbHandlers(props),
    editing: true,
    flipped,
    handles,
  }))
}

it('fades an outline branch once, independent of selection', () => {
  const group = scene([['outlines', 'plate'], ['outlines', 'plate', 0]], [['outlines', 'spare']])
  const leaf = scene([['outlines', 'plate', 1]])
  expect(group.match(/data-faded-shape="true"/g)).toHaveLength(1)
  expect(group).toContain('<g data-faded-shape="true"><path class="shape-composite" data-choose-outline="plate"')
  expect(leaf.match(/data-faded-shape="true"/g)).toHaveLength(1)
  expect(leaf).toContain('data-faded-shape="true" data-operation="subtract"')
})

it('fades all extrusions of a case without fading another case', () => {
  const markup = scene([['cases', 'upper']])
  expect(markup.match(/data-faded-shape="true"/g)).toHaveLength(2)
  expect(markup.match(/class="case-part"/g)).toHaveLength(3)
})

it('fades PCB branch, edge, or footprint artwork', () => {
  const branch = scene([['pcbs', 'main']])
  expect(branch.match(/data-faded-pcb-art="true"/g)).toHaveLength(3)
  const edge = scene([['pcbs', 'main', 'outlines', 'edge']])
  expect(edge.match(/data-faded-pcb-art="true"/g)).toHaveLength(1)
  expect(edge).toMatch(/<g data-faded-pcb-art="true">.*class="pcb-outline"/)
  const hole = ['pcbs', 'main', 'footprints', 'hole']
  const footprint = scene([hole], [hole])
  expect(footprint.match(/data-faded-pcb-art="true"/g)).toHaveLength(1)
  expect(footprint).toMatch(/<g data-faded-pcb-art="true">.+?<\/g><circle class="pcb-center-target"[^>]+><\/circle><path class="pcb-origin"/)
})

it('leaves individual artwork opaque when the whole keyboard is faded', () => {
  expect(scene([['keyboard'], ['outlines'], ['cases'], ['pcbs']]))
    .not.toMatch(/data-faded-(shape|pcb-art)/)
})

it('leaves outline, case, and footprint handles outside transparent artwork', () => {
  const outline = scene([['outlines']], [['outlines', 'plate', 0]], true, [['outlines']])
  const extrusion = scene([['cases']], [['cases', 'upper', 0]], true, [['cases']])
  const footprint = scene([['pcbs']], [['pcbs', 'main', 'footprints', 'hole']], true, [['pcbs']])
  expect(outline).toContain('data-shape-handle="scale"')
  expect(extrusion).toContain('data-shape-handle="height"')
  expect(footprint).toContain('data-rotate-footprint="true"')
  expect(outline + extrusion + footprint).not.toMatch(/data-(faded|outlined)-(shape|pcb-art)/)
})

it('keeps outlined children at full opacity under transparent parents', () => {
  const plate = ['outlines', 'plate']
  const markup = scene(
    [plate, ['cases', 'upper'], ['pcbs', 'main']],
    [[...plate, 1]],
    false,
    [[...plate, 1], ['cases', 'upper', 0], ['pcbs', 'main', 'footprints', 'hole']],
    true,
  )
  expect(markup).toContain('data-selected="true" data-outlined-shape="true" data-operation="subtract"')
  expect(markup).toContain('class="shape-composite" data-faded-shape="true" data-choose-outline="plate"')
  expect(markup.match(/data-faded-shape="true"/g)).toHaveLength(3)
  expect(markup.match(/data-outlined-shape="true"/g)).toHaveLength(2)
  expect(markup.match(/data-faded-pcb-art="true"/g)).toHaveLength(2)
  expect(markup.match(/data-outlined-pcb-art="true"/g)).toHaveLength(1)
})

it('outlines all scene artwork below an outlined keyboard', () => {
  const markup = scene([['outlines'], ['cases'], ['pcbs']], [], false, [['keyboard']])
  expect(markup.match(/data-outlined-shape="true"/g)).toHaveLength(5)
  expect(markup.match(/data-outlined-pcb-art="true"/g)).toHaveLength(4)
  expect(markup).not.toMatch(/data-faded-(shape|pcb-art)/)
})
