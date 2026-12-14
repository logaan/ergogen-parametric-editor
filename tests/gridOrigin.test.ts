import { List } from 'immutable'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  startSession,
  updateEditor,
  type Session,
} from '../src/controllers/navigation'
import { makeTool } from '../src/controllers/tools'
import { clicked, groupSelection } from '../src/models/hierarchy'
import { keyPath, type Key } from '../src/models/design'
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
  it('anchors the column once, even when the same group is grabbed on a different key', () => {
    const start = fixture()
    const keys = start.editor.current.board
    const selected = select(start, groupSelection(keys, bottom, zone), zone)
    expect(selected.editor.gridOrigin).toEqual({ x: -2, y: 14 })
    const moved = translate(translate(selected))
    const regrabbed = select(moved, groupSelection(keys, top, zone), zone)
    expect(regrabbed.editor.gridOrigin).toEqual({ x: -2, y: 14 })
    const child = select(
      regrabbed,
      List<Path>([['keys', 'top']]),
      keyPath(top).slice(0, 5),
    )
    expect(child.editor.gridOrigin).toEqual({ x: -22, y: 14 })
    const clear = select(child, List<Path>())
    expect(clear.editor.gridOrigin).toEqual({ x: 0, y: 0 })
    expect(
      select(clear, groupSelection(keys, bottom, zone), zone).editor.gridOrigin,
    ).toEqual({ x: -12, y: 14 })
  })
  it('keeps the active group when dragging a different selected group', () => {
    const start = fixture()
    const group = groupSelection(start.editor.current.board, top, zone)
    const mixed = group.push(['keys', 'thumb'])
    const moved = translate(select(start, mixed, zone))
    const next = select(moved, clicked(mixed, group), zone)
    expect(next.editor.gridOrigin).toEqual({ x: 39, y: -17 })
    expect(next.editor.tool.selection.last()).toEqual(['keys', 'thumb'])
  })
  it('anchors a new placement when the same outline part is selected at a different instance', () => {
    const start = fixture()
    const current = start.editor.current
    const path: Path = ['outlines', 'plate', 0]
    const instances = [bottom, thumb].map((pose) => ({
      pose,
      frame: { ...pose },
      vertices: [],
      profile: '',
    }))
    const part = {
      path,
      instances,
      kind: 'circle',
      scale: 1,
      operation: 'add',
      parameters: {},
    }
    const board = { ...current.board, shapes: { outlines: [part], cases: [] } }
    const session = start.set(
      'editor',
      start.editor.set('current', { ...current, board }),
    )
    const first = select(session, List([path]))
    expect(first.editor.gridOrigin).toEqual({ x: 8, y: 14 })
    expect(select(first, List([path]), [], 1).editor.gridOrigin).toEqual({
      x: 39,
      y: -17,
    })
  })
})
