import { List } from 'immutable'
import type { SetStateAction } from 'react'
import { expect, it, vi } from 'vitest'
import {
  canvasHandlers,
  initialViewport,
  type Viewport,
} from '../src/controllers/canvas'
import { boardPointer } from '../src/controllers/canvasPosition'
import { initialEditor } from '../src/controllers/editor'
import { marqueeHandlers } from '../src/controllers/marquee'
import { makeTool } from '../src/controllers/tools'
import type { Key } from '../src/models/design'

const key: Key = {
  name: 'home',
  zone: 'zone',
  column: 'main',
  row: 'home',
  x: 8,
  y: -5,
  r: 0,
  width: 18,
  height: 16,
  mirrored: false,
}
const board = { ...initialEditor.current.board, keys: List([key]) }

function surface(posed = true) {
  const matrix = {
    a: 0,
    b: 2,
    inverse: () => ({ a: 0, b: 0.5, c: 0.5, d: 0, e: -20, f: -30 }),
  }
  return {
    getScreenCTM: () => ({
      a: -2,
      b: 0,
      inverse: () => ({ a: -0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0 }),
    }),
    querySelector: () => (posed ? { getScreenCTM: () => matrix } : null),
    setPointerCapture: () => {},
  } as unknown as SVGSVGElement
}

it('reads placement positions in translated, rotated and reflected keyboard coordinates', () => {
  expect(boardPointer(surface(), 70, 56)).toEqual({
    position: { x: 8, y: -5 },
    scale: 2,
  })
  expect(boardPointer(surface(false), 70, 56)).toEqual({
    position: { x: -35, y: -28 },
    scale: 2,
  })
})

it.each(['select', 'pan'] as const)(
  'uses the correct coordinate frame in %s mode on a posed keyboard',
  (mode) => {
    let viewport = initialViewport.merge({ flipped: true, mode })
    const update = (next: SetStateAction<Viewport>) => {
      viewport = typeof next === 'function' ? next(viewport) : next
    }
    const transform = vi.fn()
    const handlers = () =>
      canvasHandlers(board, viewport, update, () => {}, transform)
    const svg = surface()
    const pointer = (clientX: number, clientY: number) =>
      ({
        button: 0,
        pointerId: 1,
        clientX,
        clientY,
        currentTarget: svg,
        target: {
          closest: (selector: string) =>
            selector === '[data-key], [data-handle-key]'
              ? { dataset: { key: key.name } }
              : null,
        },
        preventDefault: () => {},
      }) as unknown as Parameters<
        ReturnType<typeof handlers>['onPointerDown']
      >[0]

    handlers().onPointerDown(pointer(70, 56))
    handlers().onPointerMove(pointer(64, 66))
    handlers().onPointerUp(pointer(64, 66))

    if (mode === 'select') {
      expect(transform).toHaveBeenCalledWith(key, { x: 13, y: -2 })
    } else {
      expect(viewport.offset).toEqual({ x: -3, y: 5 })
      expect(transform).not.toHaveBeenCalled()
    }
  },
)

it('checks marquee hits only among the active keyboard layers', () => {
  const drawing = surface()
  const rect = { left: 65, top: 60, right: 70, bottom: 65, width: 5, height: 5 }
  const layer = (name: string) => ({
    dataset: { layerPath: JSON.stringify(['outlines', name, 0]) },
    getBoundingClientRect: () => rect,
  })
  const allLayers = vi.fn(() => [layer('active'), layer('inactive')])
  const activeLayers = vi.fn(() => [layer('active')])
  const currentTarget = {
    getScreenCTM: drawing.getScreenCTM,
    querySelectorAll: allLayers,
    querySelector: () => ({
      getScreenCTM: drawing.querySelector<SVGGraphicsElement>('')?.getScreenCTM,
      querySelectorAll: activeLayers,
    }),
  }
  const select = vi.fn()
  const path = ['outlines']
  const tool = makeTool({
    path,
    marquee: {
      kind: 'marquee',
      pointer: 1,
      mode: 'replace',
      start: { x: 8, y: -5 },
      end: { x: 13, y: -2 },
      screen: { x: 70, y: 56 },
    },
  })
  const handlers = marqueeHandlers(
    {
      board,
      config: initialEditor.current.config,
      path,
      tool,
      setTool: () => {},
      commit: () => {},
      choose: () => {},
    },
    initialViewport,
    select,
  )
  handlers.onPointerUpCapture({
    currentTarget,
    pointerId: 1,
    clientX: 64,
    clientY: 66,
    stopPropagation: () => {},
  } as unknown as Parameters<typeof handlers.onPointerUpCapture>[0])
  expect(activeLayers).toHaveBeenCalledWith('.shape-part[data-shape-index]')
  expect(allLayers).not.toHaveBeenCalled()
  expect(select).toHaveBeenCalledWith(
    List([['outlines', 'active', 0]]),
    'replace',
    List([['outlines', 'active', 0]]),
  )
})
