import type { MouseEvent, SetStateAction } from 'react'
import { expect, it } from 'vitest'
import { canvasHandlers, initialViewport, type Viewport } from '../src/controllers/canvas'
import { initialEditor } from '../src/controllers/editor'
import { padFrame } from '../src/models/transform'

function viewport(initial = initialViewport) {
  let current = initial
  const update = (action: SetStateAction<Viewport>) => {
    current = typeof action === 'function' ? action(current) : action
  }
  return {
    get current() { return current },
    handlers: canvasHandlers(initialEditor.current.board, initial, update, () => {}, () => {}),
  }
}

function canvas(width: number, height: number, bounds = { x: 20, y: 10, width: 120, height: 60 }) {
  const drawing = { clientWidth: width, clientHeight: height }
  const scene = { getBBox: () => bounds }
  const queries: Record<string, unknown> = {
    'svg.board-drawing': drawing,
    '[data-scene-bounds]': scene,
  }
  return {
    closest: () => ({ querySelector: (selector: string) => queries[selector] }),
  } as unknown as Element
}

it('uses absolute zoom presets and steps by 20 percentage points', () => {
  const app = viewport(initialViewport.set('offset', { x: 5, y: -7 }))
  for (const level of [3, 1, 2]) {
    app.handlers.setZoom(level)
    expect(app.current.zoom).toBe(level)
  }
  app.handlers.zoom(0.2)
  expect(app.current.zoom).toBeCloseTo(2.2)
  app.handlers.onZoom({
    currentTarget: { dataset: { factor: '-0.2' } },
  } as unknown as MouseEvent<HTMLButtonElement>)
  expect(app.current.zoom).toBeCloseTo(2)
  expect(app.current.offset).toEqual({ x: 5, y: -7 })
})

it.each([[300, 300], [600, 200]])('fits and fills a %sx%s viewport with the same centered baseline', (width, height) => {
  const app = viewport(initialViewport.merge({ zoom: 3, offset: { x: 5, y: -7 } }))
  const section = canvas(width, height)
  const frame = padFrame({ x: 80, y: -40, width: 120, height: 60 })
  app.handlers.fit(section)
  expect(app.current.frame).toEqual(frame)
  expect(app.current.offset).toEqual({ x: 0, y: 0 })
  expect(app.current.zoom).toBe(1)
  app.handlers.fill(section)
  expect(app.current.frame).toEqual(frame)
  const fittedScale = Math.min(width / frame.width, height / frame.height)
  const coveredScale = Math.max(width / 120, height / 60)
  expect(app.current.zoom * fittedScale).toBeCloseTo(coveredScale)
  app.handlers.setZoom(1)
  expect(app.current.zoom).toBe(1)
  expect(app.current.frame).toEqual(frame)
})

it('returns to the fitted baseline if there is no usable viewport or scene bounds', () => {
  const app = viewport(initialViewport.set('zoom', 2))
  app.handlers.fill(canvas(0, 0))
  expect(app.current.zoom).toBe(1)
  app.handlers.fill(canvas(300, 300, { x: 0, y: 0, width: 0, height: 0 }))
  expect(app.current.zoom).toBe(1)
  expect(app.current.frame).toBeUndefined()
})
