import { List, OrderedMap } from 'immutable'
import { describe, expect, it, vi } from 'vitest'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { initialViewport } from '../src/controllers/canvas'
import {
  editorHandlers,
  initialEditor,
  inspection,
} from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { hierarchyHandlers } from '../src/controllers/hierarchy'
import { pointWorkspace } from '../src/controllers/pointWorkspace'
import { read, keyPath, type Board } from '../src/models/design'
import {
  ascend,
  depth,
  groupSelection,
  inside,
  projectSelection,
} from '../src/models/hierarchy'
import { changeKeys, moveItems, applyFields } from '../src/models/selection'
import { layerSelection } from '../src/models/layerTree'
import { increment } from '../src/models/nudge'
import { write, type Path } from '../src/models/tree'

const config = read(`
points:
  zones:
    matrix:
      columns:
        left:
        right:
      rows:
        bottom:
        home:
        top:
    thumb:
      anchor.shift: [19,-20]
`)
const layout = await generate(config.toJS())
const board: Board = {
  keys: List(layout.keys),
  outlines: OrderedMap(layout.outlines),
  units: OrderedMap(layout.units),
  anchors: OrderedMap(layout.anchors),
  mirrors: OrderedMap(layout.mirrors),
  rotations: OrderedMap(layout.rotations),
  shapes: layout.shapes,
  pcb: layout.pcb,
}
const first = layout.keys[0]
const column = keyPath(first).slice(0, 5)
const zone = column.slice(0, 3)
const group = groupSelection(board, first, zone)

describe('selection levels', () => {
  it('selects whole zones at the root, columns within a zone, and keys within a column', () => {
    expect(groupSelection(board, first, []).size).toBe(6)
    expect(group.size).toBe(3)
    expect(group.last()).toEqual(['keys', first.name])
    expect(groupSelection(board, first, column).size).toBe(1)
    expect(inside(layout.keys[3], column)).toBe(false)
    expect(inside(layout.keys[3], ascend(column))).toBe(true)
    expect(ascend(zone)).toEqual([])
    expect(depth([])).toBe(3)
    expect(depth(['points'])).toBe(3)
  })
  it('updates the inspector scope while drilling down and clears selection when exiting', () => {
    let state = initialEditor.set('current', { config, name: 'Layout', board })
    const handlers = () =>
      hierarchyHandlers(
        editorHandlers(
          state,
          (next) => {
            state = typeof next === 'function' ? next(state) : next
          },
          () => {},
        ),
        initialViewport,
      )
    handlers().select(first)
    expect(state.tool.selection.size).toBe(6)
    expect(inspection(state).scope).toBe('zone')
    handlers().select(first, 'enter')
    expect(state.tool.focus).toEqual(zone)
    expect(state.tool.selection.isEmpty()).toBe(true)
    expect(inspection(state).selected).toBeUndefined()
    handlers().select(first)
    expect(state.tool.selection.size).toBe(3)
    expect(inspection(state).scope).toBe('column')
    handlers().select(first, 'enter')
    expect(state.tool.focus).toEqual(column)
    expect(state.tool.selection.isEmpty()).toBe(true)
    expect(inspection(state).selected).toBeUndefined()
    handlers().select(first)
    expect(state.tool.selection.toArray()).toEqual([['keys', first.name]])
    expect(inspection(state).scope).toBe('key')
    handlers().up()
    expect(state.tool.focus).toEqual(zone)
    expect(state.tool.selection.isEmpty()).toBe(true)
    expect(inspection(state).selected).toBeUndefined()
    expect(inspection(state).scope).toBe('config')
    handlers().up()
    expect(state.tool.focus).toEqual([])
  })
  it.each([
    { area: [], outside: 'blank' },
    { area: [], outside: 'faded' },
    { area: ['points'], outside: 'blank' },
    { area: ['points'], outside: 'faded' },
  ])(
    'resets every level on a $outside click in workspace $area',
    ({ area, outside }) => {
      let state = initialEditor.merge({
        current: { config, name: 'Layout', board },
        tool: initialEditor.tool.set('path', area),
      })
      const handlers = () =>
        hierarchyHandlers(
          editorHandlers(
            state,
            (next) => {
              state = typeof next === 'function' ? next(state) : next
            },
            () => {},
          ),
          initialViewport,
        )
      handlers().select(first, 'enter')
      handlers().select(first, 'enter')
      handlers().select(first)
      expect(state.tool.focus).toEqual(column)
      expect(state.tool.selection.size).toBe(1)
      if (outside === 'faded') {
        handlers().select(layout.keys[3])
      } else {
        const point = { x: 0, y: 0 }
        state = state.set(
          'tool',
          state.tool.set('marquee', {
            kind: 'marquee',
            pointer: 1,
            mode: 'replace',
            start: point,
            end: point,
            screen: point,
          }),
        )
        handlers().capture.onPointerUpCapture({
          currentTarget: { getScreenCTM: () => null },
          stopPropagation() {},
          pointerId: 1,
          clientX: 0,
          clientY: 0,
        } as unknown as PointerEvent<SVGSVGElement>)
      }
      expect(state.tool.path).toEqual(area)
      expect(state.tool.focus).toEqual([])
      expect(state.tool.selection.isEmpty()).toBe(true)
      expect(state.selected).toBe('')
    },
  )
  it('filters marquee hits and adds and removes complete sibling groups', () => {
    const hits = List<Path>([
      ['keys', layout.keys[3].name],
      ['keys', first.name],
    ])
    const all = projectSelection(board, true, zone, group, hits, 'add')
    expect(all.size).toBe(6)
    expect(
      projectSelection(board, true, zone, all, hits.take(1), 'remove').size,
    ).toBe(3)
    expect(
      projectSelection(board, true, column, group, hits, 'replace').size,
    ).toBe(1)
  })
  it.each([false, true])(
    'moves three keys together with Shift=%s',
    async (large) => {
      const delta = increment('ArrowLeft', large)
      const next = moveItems(config, board, group, 0, delta)
      const result = await generate(next.toJS())
      expect(delta.x).toBe(large ? -1 : -0.1)
      result.keys.forEach((item, index) =>
        expect(item.x - layout.keys[index].x).toBeCloseTo(
          index < 3 ? delta.x : 0,
          4,
        ),
      )
    },
  )
  it('rotates around a common center and resizes the whole group', async () => {
    const next = changeKeys(config, board, group, first, { r: 90, width: 16 })
    const { keys } = await generate(next.toJS())
    expect(keys[0].r).toBe(90)
    expect(keys[2].width).toBe(16)
    expect(keys[2].y).toBeCloseTo(keys[0].y)
    expect(keys[3]).toEqual(layout.keys[3])
  })
  it('propagates changes while preserving unrelated settings', () => {
    const right = keyPath(layout.keys[3]).slice(0, 5)
    const base = write(config, [...right, 'key', 'stagger'], 2)
    const edited = write(base, [...column, 'key', 'width'], 17)
    const next = applyFields(base, edited, column, List([column, right]))
    expect(next.getIn([...right, 'key', 'width'])).toBe(17)
    expect(next.getIn([...right, 'key', 'stagger'])).toBe(2)
  })
})

it('selects shared rows inside a zone and individual rows inside a column', () => {
  let state = initialEditor.set('current', { config, name: 'Layout', board })
  const handlers = () => hierarchyHandlers(
    editorHandlers(state, (next) => {
      state = typeof next === 'function' ? next(state) : next
    }, () => {}),
    initialViewport,
  )
  function pick(row: string, shiftKey = false, altKey = false) {
    handlers().onTargetSelect({
      currentTarget: { dataset: { path: JSON.stringify([...zone, 'rows', row]) } },
      button: 0,
      shiftKey,
      altKey,
      stopPropagation() {},
    } as unknown as PointerEvent<SVGGElement>)
  }
  handlers().select(first, 'enter')
  pick('home')
  expect(state.tool.path).toEqual([...zone, 'rows', 'home'])
  expect(state.tool.focus).toEqual(zone)
  pick('top', true)
  expect(state.tool.selection.size).toBe(2)
  pick('home', false, true)
  expect(state.tool.selection.toArray()).toEqual([[...zone, 'rows', 'top']])
  pick('top', false, true)
  expect(pointWorkspace(state).tool.focus).toEqual(zone)
  expect(state.tool.selection.isEmpty()).toBe(true)
  pick('home')
  handlers().select(first, 'enter')
  expect(pointWorkspace(state).tool.focus).toEqual(column)
  expect(state.tool.focus).toEqual(column)
  handlers().select(first)
  expect(state.tool.path).toEqual(keyPath(first))
})

function constructionEvent(
  path: Path,
  kind: string,
  options: { key?: string; shiftKey?: boolean; altKey?: boolean } = {},
) {
  return {
    button: 0,
    currentTarget: {
      dataset: { path: JSON.stringify(path), constructionTarget: kind },
    },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...options,
  } as unknown as PointerEvent<SVGGElement> & KeyboardEvent<SVGGElement> & MouseEvent<SVGGElement>
}

it('selects construction labels with layer semantics and enters the exact group', () => {
  let state = initialEditor.set('current', { config, name: 'Layout', board })
  const handlers = () => hierarchyHandlers(
    editorHandlers(state, (action) => {
      const next = typeof action === 'function' ? action(state) : action
      state = pointWorkspace(next)
    }, () => {}),
    initialViewport,
  )
  const layers = () => layerSelection(board, state.tool.selection, state.tool.focus).toArray()
  handlers().onTargetSelect(constructionEvent(zone, 'zone'))
  expect(layers()).toEqual([zone])
  const doubleClick = constructionEvent(zone, 'zone')
  handlers().onTargetDoubleClick(doubleClick)
  expect(doubleClick.stopPropagation).toHaveBeenCalledOnce()
  expect(state.tool.focus).toEqual(zone)
  expect(layers()).toEqual([])

  const space = constructionEvent(column, 'column', { key: ' ' })
  handlers().onTargetKeyDown(space)
  expect(space.preventDefault).toHaveBeenCalledOnce()
  expect(space.stopPropagation).toHaveBeenCalledOnce()
  expect(layers()).toEqual([column])
  const right = keyPath(layout.keys[3]).slice(0, 5)
  handlers().onTargetSelect(constructionEvent(right, 'column', { shiftKey: true }))
  expect(layers()).toEqual([column, right])
  handlers().onTargetKeyDown(constructionEvent(column, 'column', { key: ' ', altKey: true }))
  expect(layers()).toEqual([right])
  handlers().onTargetKeyDown(constructionEvent(right, 'column', { key: 'Enter' }))
  expect(state.tool.focus).toEqual(right)
  expect(layers()).toEqual([])

  const point = keyPath(layout.keys[3])
  handlers().onTargetSelect(constructionEvent(point, 'point'))
  handlers().onTargetDoubleClick(constructionEvent(point, 'point'))
  handlers().onTargetKeyDown(constructionEvent(point, 'point', { key: 'Enter' }))
  expect(state.tool.focus).toEqual(right)
  expect(layers()).toEqual([point])
})

it('lets construction labels handle pointer presses before the canvas can clear focus', () => {
  const state = initialEditor.merge({
    current: { config, name: 'Layout', board },
    tool: initialEditor.tool.set('path', ['keyboard']),
  })
  const update = vi.fn()
  const handlers = hierarchyHandlers(editorHandlers(state, update, vi.fn()), initialViewport)
  const label = {}
  handlers.capture.onPointerDownCapture({
    button: 0,
    target: { closest: (selector: string) => selector === '[data-construction-target]' ? label : null },
    stopPropagation: vi.fn(),
  } as unknown as PointerEvent<SVGSVGElement>)
  expect(update).not.toHaveBeenCalled()
})
