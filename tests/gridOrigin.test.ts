import { List } from 'immutable'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  startSession,
  updateEditor,
  type Session,
} from '../src/controllers/navigation'
import { makeTool } from '../src/controllers/tools'
import { clicked, groupSelection } from '../src/models/hierarchy'
import { initialGrid, snapPoint, workspaceGrid } from '../src/models/grid'
import { toWorkspace } from '../src/models/arrangement'
import { type Key } from '../src/models/design'
import type { Path } from '../src/models/tree'

const zone = ['points', 'zones', 'matrix']
const bottom: Key = {
  name: 'bottom',
  row: 'bottom',
  zone: 'matrix',
  column: 'index',
  mirrored: false,
  width: 18,
  height: 18,
  x: 8,
  y: 14,
  r: 90,
}
const top = { ...bottom, name: 'top', row: 'top', x: -12 }
const thumb = {
  ...bottom,
  name: 'thumb',
  column: 'thumb',
  x: 39,
  y: -17,
  r: -15,
}
function fixture() {
  vi.stubGlobal('location', { hash: '#editor' })
  const session = startSession()
  const current = session.editor.current
  const board = { ...current.board, keys: List([bottom, top, thumb]) }
  return session.merge({
    id: 'abc',
    screen: 'editor',
    editor: session.editor.set('current', { ...current, board }),
  })
}

function select(
  session: Session,
  selection: List<Path>,
  focus: Path = [],
  instance = 0,
) {
  return updateEditor(
    session,
    (editor) => editor.set('tool', makeTool({ selection, focus, instance })),
    session.id,
  )
}

function translate(session: Session) {
  return updateEditor(
    session,
    (editor) => {
      const { current, tool } = editor
      const board = {
        ...current.board,
        keys: current.board.keys.map((key) => ({ ...key, x: key.x - 5 })),
      }
      return editor.merge({
        current: { ...current, board },
        tool: tool.set(
          'selection',
          tool.selection.map((path) => [...path]),
        ),
      })
    },
    session.id,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('selection grid origin', () => {
  it('keeps snapping fixed between differently rotated selections', () => {
    const grid = initialGrid.merge({ snap: true, width: 20, height: 20 })
    const point = { x: 11, y: 7 }
    for (const pivot of [bottom, thumb]) {
      const settings = workspaceGrid(grid, pivot)
      expect(snapPoint(point, settings)).toEqual({ x: 10, y: 5 })
    }
  })

  it('snaps a rotated and translated board to the workspace grid', () => {
    const grid = initialGrid.merge({ snap: true, width: 20, height: 20 })
    const placement = {
      frame: { x: 0, y: 0, width: 40, height: 40 },
      center: { x: 11, y: 7 }, home: { x: 0, y: 0 }, angle: 30,
    }
    const snapped = snapPoint({ x: 0, y: 0 }, workspaceGrid(grid, bottom, placement))
    const result = toWorkspace(snapped, placement)
    expect(result.x).toBeCloseTo(10)
    expect(result.y).toBeCloseTo(5)
  })

  it('keeps the active group when dragging a different selected group', () => {
    const start = fixture()
    const group = groupSelection(start.editor.current.board, top, zone)
    const mixed = group.push(['keys', 'thumb'])
    const moved = translate(select(start, mixed, zone))
    const next = select(moved, clicked(mixed, group), zone)
    expect(next.editor.tool.selection.last()).toEqual(['keys', 'thumb'])
  })
})
