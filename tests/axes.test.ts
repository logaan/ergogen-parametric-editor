import { List, OrderedMap } from 'immutable'
import { describe, expect, it, vi } from 'vitest'
import { actionsFor } from '../src/controllers/actions'
import { canvasHandlers, initialViewport } from '../src/controllers/canvas'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { pcbHandlers } from '../src/controllers/pcb'
import { pointsHandlers } from '../src/controllers/points'
import { shapeHandlers } from '../src/controllers/shapes'
import { makeTool } from '../src/controllers/tools'
import { selectionAxes } from '../src/models/axes'
import { keyPath, read, type Board } from '../src/models/design'
import { rotate } from '../src/models/shapes'
import { keysFrame } from '../src/models/transform'
import type { Path } from '../src/models/tree'

const config = read(`
points:
  rotate: 12
  zones:
    fan:
      rotate: 15
      anchor: {shift: [10, 8], rotate: 18}
      columns:
        left.key.splay: 10
        right:
          key.splay: 35
          rows.top.adjust.rotate: 37
      rows: {bottom: {}, top: {}}
outlines:
  plate:
    plate:
      what: rectangle
      where: /fan_right/
      size: [19, 19]
      scale: 1.5
pcbs:
  result:
    template: kicad8
    footprints:
      holes:
        what: ceoloide/mounting_hole_npth
        where: /fan_right/
        adjust.rotate: 20
cases:
  base:
    - what: outline
      name: plate
      extrude: 3
      shift: [5, 7, 2]
      rotate: [10, 20, 36]
`)

const result = await generate(config.toJS())
const board: Board = {
  ...result,
  keys: List(result.keys),
  anchors: OrderedMap(result.anchors),
  mirrors: OrderedMap(result.mirrors),
  rotations: OrderedMap(result.rotations),
  units: OrderedMap(result.units),
  outlines: OrderedMap(result.outlines),
}
const right = board.keys.filter((key) => key.column === 'right')
const top = right.find((key) => key.row === 'top')!
const column = keyPath(top).slice(0, 5)
const point = keyPath(top)
const zone = point.slice(0, 3)
const outline = board.shapes.outlines[0]
const footprint = ['pcbs', 'result', 'footprints', 'holes']
const part = board.shapes.cases[0]
const selected = (...paths: Path[]) => List(paths)

describe('selection-local axes', () => {
  it('uses the rendered point pose and combines anchor, zone, and global rotations', () => {
    expect(selectionAxes(board, List(), 0)).toEqual({ x: 0, y: 0, r: 0 })
    expect(selectionAxes(board, selected(zone), 0)).toEqual({ ...rotate({ x: 10, y: 8 }, 27), r: 45 })
    const axes = selectionAxes(board, selected(point), 0)
    expect(axes).toEqual({ x: top.x, y: top.y, r: 127 })
  })

  it('follows the splayed column even when one key has its own rotation', () => {
    const frame = keysFrame(right)!
    const axes = selectionAxes(board, selected(column), 0)
    expect(axes.x).toBeCloseTo(frame.x)
    expect(axes.y).toBeCloseTo(frame.y)
    expect(axes.r).toBeCloseTo(90)
    const keys = right.map((key) => ['keys', key.name])
    expect(selectionAxes(board, keys, 0)).toEqual(axes)
    expect(selectionAxes(board, selected(keys.last()!), 0).r).toBe(127)
  })

  it('keeps a whole zone’s axes when the lead key moves to another column', () => {
    const selection = board.keys.map<Path>((key) => ['keys', key.name])
    const frame = keysFrame(board.keys)!
    const axes = { x: frame.x, y: frame.y, r: 45 }
    expect(selectionAxes(board, selection, 0, ['points'])).toEqual(axes)
    expect(selectionAxes(board, selection.reverse(), 0, ['points'])).toEqual(axes)
    const moved = { ...board, keys: board.keys.map((key) => ({ ...key, x: key.x + 3.4, y: key.y - 6.2 })) }
    const after = selectionAxes(moved, selection, 0, ['points'])
    expect(after.x).toBeCloseTo(axes.x + 3.4)
    expect(after.y).toBeCloseTo(axes.y - 6.2)
    expect(after.r).toBe(axes.r)
  })

  it('centers a zone row on its rendered members and follows their direction', () => {
    const row = [...zone, 'rows', 'top']
    const members = board.keys.filter((key) => key.row === 'top')
    const frame = keysFrame(members)!
    const axes = selectionAxes(board, selected(row), 0)
    const [left, right] = members.toArray()
    expect(axes.x).toBeCloseTo(frame.x)
    expect(axes.y).toBeCloseTo(frame.y)
    expect(axes.r).toBeCloseTo(Math.atan2(right.y - left.y, right.x - left.x) * 180 / Math.PI)
  })

  it('uses the selected outline or footprint instance and case Z rotation', () => {
    const outlinePose = outline.instances[1].pose
    expect(selectionAxes(board, selected(outline.path), 1)).toEqual({
      x: outlinePose.x * outline.scale,
      y: outlinePose.y * outline.scale,
      r: outlinePose.r,
    })
    const { x, y, r } = board.pcb[0].footprints[1]
    expect(selectionAxes(board, selected(footprint), 1)).toEqual({ x, y, r })
    expect(selectionAxes(board, selected(part.path), 0)).toEqual({
      x: part.frame.x + 5 - 0.42 * 2, y: part.frame.y + 7 + 0.7 * 2, r: 36,
    })
    expect(selectionAxes(board, selected(column, footprint), 1)).toEqual({ x, y, r })
    expect(selectionAxes(board, selected(footprint, column), 1).r).toBeCloseTo(90)
  })
})

describe('keyboard movement', () => {
  function controller(path: Path, instance = 0, selection = selected(path), focus: Path = []) {
    const tool = makeTool({ path, instance, selection, focus })
    const state = initialEditor.merge({ current: { config, board, name: 'Axes fixture' }, tool })
    const noop = () => {}
    const freezeFrame = vi.fn()
    const move = vi.fn()
    const handlers = { ...editorHandlers(state, noop, noop), move }
    const canvas = { ...canvasHandlers(board, initialViewport, noop, noop, noop), freezeFrame }
    const { execute } = actionsFor({
      state, handlers, canvas,
      points: pointsHandlers(handlers.tools),
      pcb: pcbHandlers(handlers.tools),
      shapes: shapeHandlers(handlers.tools),
      clips: List(), setClips: noop, dirty: false,
      pages: { search: noop, help: noop, onNew: noop },
      toggleLayers: noop,
    })
    return { execute, move, freezeFrame }
  }

  it('rotates Up once, retains both step sizes, and freezes the frame first', () => {
    const { execute, move, freezeFrame } = controller(column)
    execute('nudgeArrowUpfalse')
    execute('nudgeArrowUptrue')
    expect(move.mock.calls[0][0].x).toBeCloseTo(-0.1, 8)
    expect(move.mock.calls[1][0].x).toBeCloseTo(-1, 8)
    expect(move.mock.calls[1][0].y).toBeCloseTo(0, 8)
    expect(freezeFrame).toHaveBeenCalledTimes(2)
    expect(freezeFrame.mock.invocationCallOrder[0]).toBeLessThan(move.mock.invocationCallOrder[0])
  })

  it('uses the active footprint angle for local Right', () => {
    const { execute, move } = controller(footprint, 1)
    execute('nudgeArrowRighttrue')
    const { r } = board.pcb[0].footprints[1]
    expect(move).toHaveBeenCalledExactlyOnceWith(rotate({ x: 1, y: 0 }, r))
  })

  it('moves a Keys zone along its anchor axis rather than the last column’s splay', () => {
    const keys = board.keys.map<Path>((key) => ['keys', key.name])
    const { execute, move } = controller([], 0, keys, ['points'])
    execute('nudgeArrowUptrue')
    expect(move).toHaveBeenCalledExactlyOnceWith(rotate({ x: 0, y: 1 }, 45))
  })
})
