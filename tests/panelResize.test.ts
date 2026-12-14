import type {
  Dispatch,
  KeyboardEvent,
  PointerEvent,
  SetStateAction,
} from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  cancelPanelResize,
  panelResize,
  startPanels,
  watchPanels,
} from '../src/controllers/panelResize'

afterEach(() => vi.unstubAllGlobals())

function environment(viewport: number) {
  const browser = Object.assign(new EventTarget(), { innerWidth: viewport })
  vi.stubGlobal('window', browser)
  let state = startPanels()
  const set: Dispatch<SetStateAction<typeof state>> = (action) => {
    state = typeof action === 'function' ? action(state) : action
  }
  return {
    set,
    panels: (layers = true, details = true) =>
      panelResize(state, set, layers, details),
    resize: (width: number) => {
      browser.innerWidth = width
      browser.dispatchEvent(new Event('resize'))
    },
  }
}

function key(key: string) {
  return {
    key,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as KeyboardEvent<HTMLDivElement>
}

function pointer(clientX: number, pointerId = 1) {
  return {
    button: 0,
    clientX,
    isPrimary: true,
    pointerId,
    preventDefault: vi.fn(),
    currentTarget: {
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
    },
  } as unknown as PointerEvent<HTMLDivElement>
}

it('keeps the responsive default widths for the visible panes', () => {
  const { panels, resize, set } = environment(1200)
  const stop = watchPanels(set)
  expect(panels().layers.width).toBe(242)
  expect(panels().details.width).toBe(344)
  resize(880)
  expect(panels().layers.width).toBe(194)
  expect(panels().details.width).toBe(255)
  expect(panels(false).details.width).toBe(292)
  resize(980)
  expect(panels(false).details.width).toBe(344)
  expect(panels(true, false).layers.width).toBe(216)
  stop()
  resize(1300)
  expect(panels(true, false).layers.width).toBe(216)
})

it('preserves a resized width through visibility and window changes', () => {
  const { panels, resize, set } = environment(1200)
  const stop = watchPanels(set)
  const arrow = key('ArrowLeft')
  panels().details.handlers.onKeyDown(arrow)
  expect(panels().details.width).toBe(354)
  expect(arrow.preventDefault).toHaveBeenCalled()
  expect(arrow.stopPropagation).toHaveBeenCalled()
  expect(panels(false).details.width).toBe(354)
  resize(701)
  expect(panels().details.width).toBe(261)
  expect(panels().layers.width + panels().details.width).toBe(421)
  resize(1200)
  expect(panels(true, false).layers.width).toBe(242)
  expect(panels().details.width).toBe(354)
  panels().details.handlers.onDoubleClick()
  expect(panels().details.width).toBe(344)
  stop()
})

it('supports arrow movement and keyboard limits on the layers separator', () => {
  const { panels } = environment(1200)
  panels().layers.handlers.onKeyDown(key('ArrowRight'))
  expect(panels().layers.width).toBe(252)
  panels().layers.handlers.onKeyDown(key('End'))
  expect(panels().layers.width).toBe(576)
  panels().layers.handlers.onKeyDown(key('Home'))
  expect(panels().layers.width).toBe(160)
})

it('captures the active pointer and handles drag completion or cancellation', () => {
  const { panels, set } = environment(1200)
  const down = pointer(242)
  panels().layers.handlers.onPointerDown(down)
  expect(down.currentTarget.setPointerCapture).toHaveBeenCalledWith(1)
  panels().layers.handlers.onPointerMove(pointer(312, 2))
  expect(panels().layers.width).toBe(242)
  panels().layers.handlers.onPointerMove(pointer(312))
  expect(panels().layers.width).toBe(312)
  panels().layers.handlers.onPointerUp(pointer(340))
  panels().layers.handlers.onPointerMove(pointer(500))
  expect(panels().layers.width).toBe(340)

  panels().details.handlers.onPointerDown(pointer(856))
  panels().details.handlers.onPointerMove(pointer(820))
  expect(panels().details.width).toBe(380)
  cancelPanelResize(set)
  panels().details.handlers.onPointerMove(pointer(800))
  expect(panels().details.width).toBe(380)
})
