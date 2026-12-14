import { List, Set } from 'immutable'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { canvasHandlers, initialViewport } from '../src/controllers/canvas'
import { initialEditor, editorHandlers } from '../src/controllers/editor'
import { gridHandlers } from '../src/controllers/grid'
import { initialGrid } from '../src/models/grid'
import { keyPath, type Board, type Key } from '../src/models/design'
import { keyboardId } from '../src/models/layerTree'
import { shapeHandlers } from '../src/controllers/shapes'
import { pcbHandlers } from '../src/controllers/pcb'
import { Scene } from '../src/view/Scene'
import { Canvas, type Companion } from '../src/view/Canvas'

function renderCanvas(
  expanded: boolean,
  toolActive = false,
  flipped = false,
  board: Board = initialEditor.current.board,
  orderedKeys?: List<Key>,
  selected?: Key,
  companions?: List<Companion>,
  layers: Pick<Partial<ComponentProps<typeof Canvas>>, 'faded' | 'outlined' | 'hidden' | 'visibility' | 'gridPose'> = {},
) {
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
      activeBoardId: companions && 'active',
      pose: companions && { x: 80, y: -11, r: 15 },
      companions,
      onActivate: vi.fn(),
      keyboardOverlay: companions && createElement('g', { 'data-keyboard-overlay': true }),
      orderedKeys,
      grid,
      scene,
      gridControls: gridHandlers(vi.fn()),
      hidden: Set<string>(),
      area: selected && 'points',
      selection: selected ? List([keyPath(selected)]) : initialEditor.tool.selection,
      selected,
      viewport,
      toolActive,
      handlers: { ...handlers, onMode: vi.fn() },
      ...layers,
    }),
  )
}

it('groups selection, grid settings and zoom in that order', () => {
  const markup = renderCanvas(false)
  expect(markup).toMatch(
    /Select and move objects.*Pan canvas.*canvas-tool-divider.*Selection visibility.*Flip board.*canvas-tool-divider.*Grid settings.*canvas-tool-divider.*Fit board.*Zoom out.*Zoom in/,
  )
  expect(markup).not.toContain('Show grid')
  expect(markup).not.toContain('Snap to grid')
  expect(markup).not.toContain('board-grid-major')
  expect(renderCanvas(true)).not.toMatch(/Major grid preset|Grid width|Grid height/)
  expect(renderCanvas(true)).toMatch(
    /id="canvas-grid-settings".*Show grid.*Snap to grid/,
  )
})

it('renders the grid at the entered zone anchor', () => {
  const gridPose = { x: 18, y: -17, r: 25 }
  const markup = renderCanvas(false, false, false, undefined, undefined, undefined, undefined, { gridPose })
  expect(markup).toContain('translate(18,17) rotate(-25)')
  expect(markup).toContain('board-grid-margin')
})

it('describes the visibility shortcut and reflects all four layer states', () => {
  expect(renderCanvas(false)).toMatch(/aria-label="Selection visibility"[^>]*disabled=""/)
  const states = ['visible', 'transparent', 'outline', 'hidden'] as const
  for (const state of states) {
    const expanded = state === 'outline'
    const markup = renderCanvas(false, false, false, undefined, undefined, undefined, undefined, {
      visibility: { state, expanded, toggle: vi.fn(), choose: vi.fn() },
    })
    expect(markup).toContain(`title="Selection visibility (Shift+T) · Double-click to ${state === 'hidden' ? 'show' : 'hide'}"`)
    expect(markup).toContain(`aria-keyshortcuts="Shift+T" aria-expanded="${expanded}"`)
    expect(markup).toContain(`data-selection-visibility="${state}"`)
    expect(markup.includes('id="canvas-visibility-drawer"')).toBe(expanded)
  }
})

it('shows all fit and zoom aliases and uses 20 percentage-point zoom steps', () => {
  const markup = renderCanvas(false)
  expect(markup).toContain('title="Fit board (Mod+0 or F)" aria-keyshortcuts="Control+0 Meta+0 F"')
  expect(markup).toMatch(/title="Zoom out \(Mod\+- or Mod\+_ or -\)[^"]*"[^>]*data-factor="-0.2"/)
  expect(markup).toMatch(/title="Zoom in \(Mod\+\+ or Mod\+= or \+ or =\)[^"]*"[^>]*data-factor="0.2"/)
})

it('fades point geometry independently from selection and preserves the geometry of hidden keyboards', () => {
  const key: Key = {
    name: 'home', zone: 'matrix', column: 'inner', row: 'home', mirrored: false,
    x: 3, y: 4, r: 0, width: 18, height: 18,
  }
  const board = { ...initialEditor.current.board, keys: List([key]) }
  const faded = Set([JSON.stringify(keyPath(key))])
  const point = renderCanvas(false, false, false, board, undefined, undefined, undefined, { faded })
  expect(point).toMatch(/opacity="0.5"><g class="board-key" data-key="home"[^>]*aria-pressed="false"/)
  const transparent = renderCanvas(false, false, false, board, undefined, undefined, undefined, { faded: faded.add(keyboardId) })
  expect(transparent).toMatch(/data-active-board="true" data-board-visibility="transparent" data-board-faded="true".*opacity="1"><g class="board-key" data-key="home"/)
  const outline = renderCanvas(false, false, false, board, undefined, undefined, undefined, { faded: Set([keyboardId]), outlined: faded })
  expect(outline).toMatch(/data-active-board="true" data-board-visibility="transparent" data-board-faded="false".*opacity="1"><g class="board-key" data-key="home"[^>]*data-point-visibility="outline"/)
  const hidden = renderCanvas(false, false, false, board, undefined, undefined, undefined, { hidden: Set([keyboardId]) })
  expect(hidden).toMatch(/data-active-board="true" data-board-visibility="hidden".*class="board-key" data-key="home"/)
})

it('translates companion geometry within the canvas bounds and keeps its keys inert', () => {
  const key: Key = {
    name: 'companion_key', zone: 'matrix', column: 'inner', row: 'home', mirrored: false,
    x: 3, y: 4, r: 0, width: 18, height: 18,
  }
  const board = { ...initialEditor.current.board, keys: List([key]) }
  const companion = {
    id: 'example', name: 'Example', board, orderedKeys: board.keys, hidden: Set<string>(),
    scene: createElement('path', { 'data-companion-scene': true, d: 'M0 0h4' }),
    offset: { x: 180, y: 20, r: -30 },
  }
  const markup = renderCanvas(false, false, true, undefined, undefined, undefined, List([companion]))
  expect(markup).toMatch(/data-scene-bounds="true".*data-board-id="example" transform="translate\(180,-20\) rotate\(30\)"/)
  const companionMarkup = markup.slice(markup.indexOf('data-board-id="example"'), markup.indexOf('data-board-id="active"'))
  expect(companionMarkup).toContain('<title>Edit Example</title>')
  expect(companionMarkup).toContain('inert="" aria-hidden="true"')
  expect(companionMarkup).toMatch(/data-board-content="example".*class="canvas-keys".*data-key="companion_key"[^>]*data-display-only="true".*data-companion-scene/)
  expect(companionMarkup).not.toContain('tabindex')
  expect(companionMarkup).not.toContain('data-handle')
  expect(markup).toMatch(/data-board-id="active" data-active-board="true" transform="translate\(80,11\) rotate\(-15\)".*data-board-content="active"/)
  expect(markup).toContain('<g class="overlay" transform="translate(80,11) rotate(-15)"></g><g data-keyboard-overlay="true"></g>')
  expect(markup).toContain('Fit all boards (Mod+0 or F)')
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

it('draws custom and fallback key legends and keeps full names in their tooltips', () => {
  const key: Key = {
    name: 'matrix_inner_home',
    zone: 'matrix',
    column: 'inner',
    row: 'home',
    legend: 'P7',
    mirrored: false,
    x: 0,
    y: 0,
    r: 0,
    width: 18,
    height: 18,
  }
  const fallback = { ...key, name: 'matrix_outer_top', column: 'outer', row: 'top', legend: undefined }
  const same = { ...key, name: 'same', legend: 'same' }
  const board = { ...initialEditor.current.board, keys: List([key, fallback, same]) }
  const markup = renderCanvas(false, false, false, board)
  expect(markup).toContain('<title>matrix_inner_home · P7 · Select')
  expect(markup).toContain('<title>matrix_outer_top · outer_top · Select')
  expect(markup).toContain('<title>same · Select')
  expect(Array.from(markup.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g), ([, line]) => line)).toEqual([
    'P7',
    'outer_',
    'top',
    'same',
  ])
})

it('fits the entire legend in multiple lines on narrow keycaps', () => {
  const key: Key = {
    name: 'matrix_inner_home',
    zone: 'matrix',
    column: 'inner',
    row: 'home',
    legend: 'north-east-serial_bus_123',
    mirrored: false,
    x: 0,
    y: 0,
    r: 0,
    width: 9,
    height: 14,
  }
  const board = { ...initialEditor.current.board, keys: List([key]) }
  const markup = renderCanvas(false, false, false, board)
  const lines = Array.from(markup.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g), ([, line]) => line)
  const fontSize = Number(markup.match(/class="key-legend" font-size="([^"]+)"/)?.[1])
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.join('')).toBe(key.legend)
  expect(fontSize).toBeLessThan(2.6)
  expect(fontSize).toBeGreaterThan(0)
})

it('paints helper points in the supplied order with standard point interactions', () => {
  const key: Key = {
    name: 'switch',
    zone: 'matrix',
    column: 'inner',
    row: 'home',
    mirrored: false,
    x: 0,
    y: 0,
    r: 0,
    width: 18,
    height: 18,
  }
  const helper = { ...key, name: 'reference', column: 'reference', legend: 'HELPER', helper: true }
  const mirrored = { ...helper, name: 'mirror_reference', mirrored: true }
  const keys = List([helper, key, mirrored])
  const board = { ...initialEditor.current.board, keys }
  const ordered = List([mirrored, key, helper])
  for (const flipped of [false, true]) {
    const markup = renderCanvas(false, false, flipped, board, ordered, helper)
    expect(markup).toMatch(
      /data-key="mirror_reference"[^>]*data-display-only="true"[^>]*><title>Helper point mirror_reference<\/title><circle class="helper-target".*data-key="reference"[^>]*role="button"[^>]*aria-pressed="true"[^>]*><title>Helper point reference · Select \(Enter or Space\) · Move \(arrows, Shift for larger steps\)<\/title><circle class="helper-target"[^>]*><\/circle><circle class="helper-mark"[^>]*><\/circle><path class="helper-mark"/,
    )
    expect(markup.indexOf(`data-key="${key.name}"`)).toBeGreaterThan(
      markup.indexOf('data-key="mirror_reference"'),
    )
    expect(markup.indexOf(`data-key="${key.name}"`)).toBeLessThan(
      markup.indexOf('data-key="reference"'),
    )
    expect(markup.match(/class="key-shell"/g)).toHaveLength(1)
    expect(markup).not.toContain('HELPER')
  }
})
