import { Set } from 'immutable'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { canvasHandlers, initialViewport } from '../src/controllers/canvas'
import { initialEditor } from '../src/controllers/editor'
import { gridHandlers } from '../src/controllers/grid'
import { initialGrid } from '../src/models/grid'
import { Canvas } from '../src/view/Canvas'

function renderCanvas(expanded: boolean, toolActive = false) {
  const { board } = initialEditor.current
  const grid = initialGrid.set('expanded', expanded)
  const handlers = canvasHandlers(
    board,
    initialViewport,
    vi.fn(),
    vi.fn(),
    vi.fn(),
  )
  return renderToStaticMarkup(
    createElement(Canvas, {
      board,
      grid,
      gridControls: gridHandlers(grid, vi.fn()),
      gridAngle: 0,
      gridOrigin: { x: 0, y: 0 },
      hidden: Set<string>(),
      selection: initialEditor.tool.selection,
      selected: undefined,
      viewport: initialViewport,
      toolActive,
      handlers: { ...handlers, onMode: vi.fn() },
    }),
  )
}

it('groups selection, grid settings and zoom in that order', () => {
  const markup = renderCanvas(false)
  expect(markup).toMatch(
    /Select and move objects.*Pan canvas.*canvas-tool-divider.*Grid settings.*canvas-tool-divider.*Fit board.*Zoom out.*Zoom in/,
  )
  expect(markup).not.toContain('Show grid')
  expect(markup).not.toContain('Snap to grid')
  expect(renderCanvas(true)).toMatch(
    /id="canvas-grid-settings".*Show grid.*Snap to grid/,
  )
})

it('only marks Select active when no other editing tool is active', () => {
  expect(renderCanvas(false)).toContain(
    'aria-pressed="true" data-mode="select"',
  )
  expect(renderCanvas(false, true)).toContain(
    'aria-pressed="false" data-mode="select"',
  )
})
