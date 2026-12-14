import { Set } from 'immutable'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { canvasHandlers, initialViewport } from '../src/controllers/canvas'
import { initialEditor, editorHandlers } from '../src/controllers/editor'
import { gridHandlers } from '../src/controllers/grid'
import { initialGrid } from '../src/models/grid'
import { shapeHandlers } from '../src/controllers/shapes'
import { pcbHandlers } from '../src/controllers/pcb'
import { Scene } from '../src/view/Scene'
import { Canvas } from '../src/view/Canvas'

function renderCanvas(expanded: boolean, toolActive = false, flipped = false) {
  const { board } = initialEditor.current
  const grid = initialGrid.set('expanded', expanded)
  const viewport = initialViewport.set('flipped', flipped)
  const handlers = canvasHandlers(board, viewport, vi.fn(), vi.fn(), vi.fn())
  const { tools } = editorHandlers(initialEditor, vi.fn(), vi.fn())
  const scene = createElement(Scene, {
    ...tools,
    flipped,
    editing: true,
    hidden: Set<string>(),
    shapes: shapeHandlers(tools),
    pcb: pcbHandlers(tools, flipped),
  })
  return renderToStaticMarkup(
    createElement(Canvas, {
      board,
      grid,
      scene,
      gridControls: gridHandlers(grid, vi.fn()),
      gridAngle: 0,
      gridOrigin: { x: 0, y: 0 },
      hidden: Set<string>(),
      selection: initialEditor.tool.selection,
      selected: undefined,
      viewport,
      toolActive,
      handlers: { ...handlers, onMode: vi.fn() },
    }),
  )
}

it('groups selection, grid settings and zoom in that order', () => {
  const markup = renderCanvas(false)
  expect(markup).toMatch(
    /Select and move objects.*Pan canvas.*Flip board.*canvas-tool-divider.*Grid settings.*canvas-tool-divider.*Fit board.*Zoom out.*Zoom in/,
  )
  expect(markup).not.toContain('Show grid')
  expect(markup).not.toContain('Snap to grid')
  expect(renderCanvas(true)).toMatch(
    /id="canvas-grid-settings".*Show grid.*Snap to grid/,
  )
})

it('shows which side of the board is visible and layers the keys accordingly', () => {
  const front = renderCanvas(false)
  expect(front).toContain(
    'title="View back of board (Shift+F)" aria-keyshortcuts="Shift+F" aria-pressed="false"',
  )
  expect(front).toMatch(
    /data-scene-layer="pcbs".*data-scene-layer="outlines".*class="canvas-keys"/,
  )

  const back = renderCanvas(false, false, true)
  expect(back).toContain(
    'title="View front of board (Shift+F)" aria-keyshortcuts="Shift+F" aria-pressed="true"',
  )
  expect(back).toContain('class="board-drawing" data-flipped="true"')
  expect(back).toContain('<span>Back</span>')
  expect(back).toMatch(
    /class="canvas-keys".*data-scene-layer="outlines".*data-scene-layer="pcbs"/,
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
