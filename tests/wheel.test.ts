import type { SetStateAction } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { canvasHandlers, initialViewport, type Viewport } from '../src/controllers/canvas'
import { initialEditor } from '../src/controllers/editor'

const frame = { x: 0, y: 0, width: 100, height: 100 }
const noop = () => {}

beforeEach(() => {
  vi.stubGlobal('DOMPoint', class {
    constructor(readonly x: number, readonly y: number) {}

    matrixTransform(matrix: { a: number; d: number }) {
      return { x: this.x * matrix.a, y: this.y * matrix.d }
    }
  })
})

afterEach(() => vi.unstubAllGlobals())

function input(viewport = initialViewport.set('frame', frame), toolDragging = false) {
  const svg = Object.assign(new EventTarget(), {
    clientWidth: 800,
    clientHeight: 600,
    getScreenCTM() {
      const scale = viewport.zoom * 2
      const xScale = viewport.flipped ? -scale : scale
      return { a: xScale, b: 0, inverse: () => ({ a: 1 / xScale, d: 1 / scale }) }
    },
  })
  const update = (next: SetStateAction<Viewport>) => {
    viewport = typeof next === 'function' ? next(viewport) : next
  }
  const handlers = canvasHandlers(initialEditor.current.board, viewport, update, noop, noop, undefined, undefined, toolDragging)
  const cleanup = handlers.wheelRef(svg as unknown as SVGSVGElement)

  function send(type: string, values: object = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      deltaX: 0,
      deltaY: 0,
      deltaMode: 0,
      clientX: 20,
      clientY: -30,
      ...values,
    })
    svg.dispatchEvent(event)
    return event
  }

  return {
    send,
    wheel: (values: Partial<WheelEventInit>) => send('wheel', values),
    now: () => viewport,
    cleanup,
  }
}

it.each([1, 2, 4])('pans in screen pixels at %sx zoom', (zoom) => {
  const { wheel, now } = input(initialViewport.merge({ zoom, frame }))
  expect(wheel({ deltaX: 36, deltaY: 54 }).defaultPrevented).toBe(true)
  expect(now().offset).toEqual({ x: 18 / zoom, y: -27 / zoom })
  expect(now().zoom).toBe(zoom)
})

it('normalizes line and page deltas and pans horizontally with Shift', () => {
  const { wheel, now } = input()
  wheel({ deltaY: 3, deltaMode: 1, shiftKey: true })
  expect(now().offset).toEqual({ x: 24, y: 0 })
  wheel({ deltaX: 0.5, deltaY: 1, deltaMode: 2, shiftKey: true })
  expect(now().offset).toEqual({ x: 224, y: -300 })
})

it('reverses horizontal scrolling and anchors wheel zoom to the reflected pointer', () => {
  const { wheel, now } = input(initialViewport.merge({ frame, flipped: true }))
  wheel({ deltaX: 36, deltaY: 54 })
  expect(now().offset).toEqual({ x: -18, y: -27 })
  wheel({ deltaY: -100, ctrlKey: true })
  const ratio = 1 / Math.exp(0.15)
  expect(now().offset.x).toBeCloseTo(-18 * ratio - 10 * (1 - ratio))
  expect(now().offset.y).toBeCloseTo(-27 * ratio + 15 * (1 - ratio))
})

it.each([
  ['ctrlKey', 20, 0.2],
  ['ctrlKey', 100, 0.15],
  ['metaKey', 100, 0.15],
])('zooms at the pointer for %s wheel events with a %spx delta', (key, delta, exponent) => {
  const { wheel, now } = input()
  wheel({ deltaY: -delta, [key]: true })
  const zoom = Math.exp(exponent)
  expect(now().zoom).toBeCloseTo(zoom)
  expect(now().offset.x).toBeCloseTo(10 * (1 - 1 / zoom))
  expect(now().offset.y).toBeCloseTo(15 * (1 - 1 / zoom))
})

it('applies Safari pinch scale once and resumes wheel handling after pinch ends', () => {
  const { send, wheel, now } = input()
  expect(send('gesturestart').defaultPrevented).toBe(true)
  wheel({ deltaY: -100, ctrlKey: true })
  expect(now().zoom).toBe(1)
  send('gesturechange', { scale: 1.5 })
  send('gesturechange', { scale: 2 })
  expect(now().zoom).toBe(2)
  send('gestureend')
  wheel({ deltaY: -100, ctrlKey: true })
  expect(now().zoom).toBeCloseTo(2 * Math.exp(0.15))
})

it('preserves an active tool drag and removes handlers during cleanup', () => {
  const { wheel, now, cleanup } = input(undefined, true)
  expect(wheel({ deltaY: 100 }).defaultPrevented).toBe(true)
  expect(now().offset).toEqual({ x: 0, y: 0 })
  cleanup?.()
  expect(wheel({ deltaY: 100 }).defaultPrevented).toBe(false)
})
