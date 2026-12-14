import { List } from 'immutable'
import type { PointerEvent, SetStateAction } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { actionsFor, keyboardAction } from '../src/controllers/actions'
import { canvasHandlers, initialViewport, type Viewport } from '../src/controllers/canvas'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { pcbHandlers } from '../src/controllers/pcb'
import { pointsHandlers } from '../src/controllers/points'
import { shapeHandlers } from '../src/controllers/shapes'
import { makeTool } from '../src/controllers/tools'
import { read, type Key } from '../src/models/design'
import { initialGrid, type SnapGrid } from '../src/models/grid'
import { changeKeys } from '../src/models/selection'
import type { Vector } from '../src/models/transform'

const config = read(`
points.zones.main:
  anchor.shift: [3, 7]
  columns: {one: {}}
  rows: {home: {}, top: {}}
`)
const rendered = await generate(config.toJS())
const key = rendered.keys[0]
const grid = initialGrid.merge({ preset: 'custom', width: 20, height: 20, snap: true })
const settings: SnapGrid = { grid, angle: 0 }
const noop = () => {}

function pointer(
  drag: NonNullable<Viewport['drag']>,
  delta: Vector,
  active: SnapGrid,
  flipped = false,
) {
  const board = { ...initialEditor.current.board, keys: List(rendered.keys) }
  const origin = { ...drag.origin, inverse: { ...drag.origin.inverse, a: flipped ? -0.1 : 0.1 } }
  let viewport = initialViewport.merge({ drag: { ...drag, origin }, flipped })
  const update = (next: SetStateAction<Viewport>) => {
    viewport = typeof next === 'function' ? next(viewport) : next
  }
  const transform = vi.fn()
  const handlers = () => canvasHandlers(board, viewport, update, noop, transform, undefined, active)
  const event = { pointerId: 1, clientX: delta.x * 10, clientY: -delta.y * 10 } as PointerEvent<SVGSVGElement>
  handlers().onPointerMove(event)
  const preview = viewport.drag?.kind === 'pan' ? undefined : viewport.drag?.preview
  handlers().onPointerUp(event)
  return { board, preview, transform, viewport }
}

const origin = {
  screen: { x: 0, y: 0 }, world: { x: 0, y: 0 }, scale: 10,
  inverse: { a: 0.1, b: 0, c: 0, d: 0.1, e: 0, f: 0 },
}

describe('key pointer snapping', () => {
  it('moves keys and pans with the pointer on a flipped board', () => {
    const active = { grid: grid.set('snap', false), angle: 0 }
    const base = { pointerId: 1, origin }
    const delta = { x: 4, y: 2 }
    const moved = pointer({ ...base, key, kind: 'move' }, delta, active, true)
    expect(moved.transform).toHaveBeenCalledExactlyOnceWith(key, {
      x: key.x - 4,
      y: key.y + 2,
    })
    const panned = pointer({ ...base, kind: 'pan', offset: origin.world }, delta, active, true)
    expect(panned.viewport.offset).toEqual({ x: 4, y: -2 })
  })

  it('snaps the grabbed center and preserves the offset between selected keys', async () => {
    const moved = pointer({ pointerId: 1, origin, key, kind: 'move' }, { x: 3.2, y: -2.1 }, settings)
    expect(moved.preview).toEqual({ x: 5, y: 5 })
    expect(moved.transform).toHaveBeenCalledExactlyOnceWith(key, moved.preview)
    const selection = moved.board.keys.map(point => ['keys', point.name])
    const next = changeKeys(config, moved.board, selection, key, moved.preview!)
    const output = await generate(next.toJS())
    expect(output.keys.map(({ x, y }) => ({ x, y }))).toEqual([{ x: 5, y: 5 }, { x: 5, y: 24 }])
  })

  it('snaps the moving corner of a rotated key and leaves its opposite corner fixed', () => {
    const rotated = { ...key, width: 18, height: 12, r: 90 }
    const drag = { pointerId: 1, origin, key: rotated, kind: 'resize', corner: 'southeast' } as const
    const { preview, transform } = pointer(drag, { x: 4, y: 1 }, settings)
    expect(preview).toMatchObject({ x: 6, y: 6.5, width: 17, height: 18 })
    expect(transform).toHaveBeenCalledExactlyOnceWith(rotated, preview)
    const { x, y, width, height } = preview!
    expect({ x: x! + height! / 2, y: y! + width! / 2 }).toEqual({ x: 15, y: 15 })
    expect({ x: x! - height! / 2, y: y! - width! / 2 }).toEqual({ x: -3, y: -2 })
  })

  it('does not commit a move in the same grid cell and leaves unsnapped movement unchanged', () => {
    const drag = { pointerId: 1, origin, key: { ...key, x: 5, y: 5 }, kind: 'move' } as const
    expect(pointer(drag, { x: 1, y: 1 }, settings).transform).not.toHaveBeenCalled()
    const disabled = { grid: grid.set('snap', false), angle: 0 }
    expect(pointer(drag, { x: 1, y: 1 }, disabled).preview).toEqual({ x: 6, y: 6 })
  })

  it('snaps a grouped move by its pivot even when the grabbed key is off the grid', async () => {
    const pivot = { x: 3, y: 16.5 }
    const active = { ...settings, origin: pivot, pivot }
    const drag = { pointerId: 1, origin, key, kind: 'move' } as const
    expect(pointer(drag, { x: 1.5, y: 1.75 }, active).transform).not.toHaveBeenCalled()
    const moved = pointer(drag, { x: 3.2, y: 3.1 }, active)
    expect(moved.preview).toEqual({ x: 8, y: 12 })
    const selection = moved.board.keys.map(point => ['keys', point.name])
    const output = await generate(changeKeys(config, moved.board, selection, key, moved.preview!).toJS())
    expect(output.keys.map(({ x, y }) => ({ x, y }))).toEqual([{ x: 8, y: 12 }, { x: 8, y: 31 }])
  })
})

function keyboard(position: Key, options: SnapGrid, pending?: Vector, flipped = false) {
  const board = { ...initialEditor.current.board, keys: List([position]) }
  const current = { config, board, name: 'Snap fixture' }
  const state = initialEditor.merge({
    current,
    tool: makeTool({ selection: List([['keys', position.name]]) }),
    pending: pending ? { ...current, movement: pending } : null,
  })
  const move = vi.fn()
  const handlers = { ...editorHandlers(state, noop, noop), move }
  let viewport = initialViewport.set('flipped', flipped)
  const update = (next: SetStateAction<Viewport>) => {
    viewport = typeof next === 'function' ? next(viewport) : next
  }
  const canvas = canvasHandlers(board, viewport, update, noop, noop, undefined, options)
  const gridControls = { toggleSnap: vi.fn(), toggleControls: vi.fn() }
  const actions = actionsFor({
    state, handlers, canvas, gridControls,
    points: pointsHandlers(handlers.tools),
    pcb: pcbHandlers(handlers.tools),
    shapes: shapeHandlers(handlers.tools),
    pages: { outputs: noop, search: noop, help: noop, onHome: noop, onOpen: noop },
    clips: List(), setClips: noop, dirty: false, toggleLayers: noop,
  })
  return { ...actions, move, gridControls, viewport: () => viewport }
}

describe('keyboard snapping', () => {
  it('reverses horizontal nudges when flipped and toggles only the viewport', () => {
    const controls = keyboard({ ...key, x: 5, y: 5 }, settings, undefined, true)
    controls.execute('nudgeArrowRightfalse')
    expect(controls.move).toHaveBeenLastCalledWith({ x: -5, y: 0 })
    controls.execute('nudgeArrowUpfalse')
    expect(controls.move).toHaveBeenLastCalledWith({ x: 0, y: 5 })
    const previous = controls.viewport()
    const shortcut = { key: 'F', shiftKey: true } as KeyboardEvent
    expect(keyboardAction(shortcut, controls.actions)?.id).toBe('flip')
    controls.execute('flip')
    expect(controls.viewport()).toEqual(previous.set('flipped', false))
  })

  it('steps along the rotated grid axis while accounting for queued moves', () => {
    const position = { ...key, x: -7, y: 2, r: 90 }
    const options = { grid: grid.set('height', 12), angle: 90 }
    const first = keyboard(position, options)
    first.execute('nudgeArrowUpfalse')
    expect(first.move.mock.calls[0][0]).toMatchObject({ x: -2, y: expect.closeTo(0, 12) })
    const next = keyboard(position, options, { x: -2, y: 0 })
    next.execute('nudgeArrowUpfalse')
    expect(next.move.mock.calls[0][0]).toMatchObject({ x: expect.closeTo(-3, 12), y: expect.closeTo(0, 12) })
    const major = keyboard(position, options)
    major.execute('nudgeArrowUptrue')
    expect(major.move.mock.calls[0][0]).toMatchObject({ x: -5, y: expect.closeTo(0, 12) })
    expect(major.actions.find(action => action.id === 'nudgeArrowUptrue')?.label).toContain('major grid line')
  })

  it('advances past a recently rounded grid line instead of snapping back to it', () => {
    const rounded = keyboard({ ...key, x: -4.9999 }, settings)
    rounded.execute('nudgeArrowLeftfalse')
    expect(rounded.move.mock.calls[0][0].x).toBeCloseTo(-5.0001, 8)
    expect(rounded.move.mock.calls[0][0].y).toBe(0)
  })

  it('steps from the selected origin and keeps it fixed across queued moves', () => {
    const position = { ...key, x: -7, y: 2, r: 90 }
    const options = { grid: grid.set('height', 12), angle: 90, origin: position }
    const first = keyboard(position, options)
    first.execute('nudgeArrowUpfalse')
    expect(first.move.mock.calls[0][0]).toMatchObject({ x: -3, y: expect.closeTo(0, 12) })
    const next = keyboard(position, options, { x: -3, y: 4 })
    next.execute('nudgeArrowUpfalse')
    expect(next.move.mock.calls[0][0]).toMatchObject({ x: expect.closeTo(-3, 12), y: expect.closeTo(0, 12) })
    next.execute('nudgeArrowUptrue')
    expect(next.move.mock.calls[1][0]).toMatchObject({ x: expect.closeTo(-9, 12), y: expect.closeTo(0, 12) })
  })

  it('keeps S for snapping and modifier-S for downloading', () => {
    const controls = keyboard(key, settings)
    const pressed = (key: string, modifiers: Partial<KeyboardEvent> = {}) =>
      keyboardAction({ key, ...modifiers } as KeyboardEvent, controls.actions)?.id
    expect(pressed('s')).toBe('snap-grid')
    expect(pressed('s', { ctrlKey: true })).toBe('save')
    expect(pressed('s', { metaKey: true })).toBe('save')
    controls.execute('snap-grid')
    controls.execute('grid-controls')
    expect(controls.gridControls.toggleSnap).toHaveBeenCalledOnce()
    expect(controls.gridControls.toggleControls).toHaveBeenCalledOnce()
  })
})
