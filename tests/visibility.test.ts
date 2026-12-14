import { List, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { initialTree, treeHandlers } from '../src/controllers/layerTree'
import { keyPath, read } from '../src/models/design'
import type { Path } from '../src/models/tree'
import { isHidden, keyHidden, visibleHits } from '../src/models/visibility'

const points = ['points']
const zone = [...points, 'zones', 'key']
const column = [...zone, 'columns', 'key']
const otherColumn = [...zone, 'columns', 'other']
const marker = [...points, 'zones', 'marker']
const config = read(`
points:
  key.width: 15
  mirror: 50
  zones:
    key:
      key.width: 16
      columns:
        key.key.width: 17
        other: {}
      rows:
        key: {}
    marker:
      anchor.shift: [22, 27]
`)

describe('Key default visibility', () => {
  it.each([
    [points, ['key_key_key', 'key_other_key', 'marker']],
    [zone, ['key_key_key', 'key_other_key']],
    [column, ['key_key_key']],
  ])('hides generated keys in the %j scope', async (parent, names) => {
    const keys = List((await generate(config.toJS())).keys)
    const board = { ...initialEditor.current.board, keys }
    const defaults = [...parent, 'key']
    const hidden = Set([JSON.stringify(defaults)])
    const originals = names.flatMap((name) => [name, 'mirror_' + name])
    expect(
      keys
        .filter((key) => keyHidden(hidden, key, board))
        .map((key) => key.name)
        .sort()
        .toArray(),
    ).toEqual(originals.sort())

    const generatedRows = keys.filterNot((key) => key.mirrored).map(keyPath)
    const unrelated: Path[] = [
      points,
      zone,
      column,
      otherColumn,
      marker,
      [...zone, 'rows', 'key'],
      [...points, 'mirror'],
      ['outlines', 'key'],
    ]
    expect(isHidden(hidden, defaults)).toBe(true)
    expect(
      visibleHits(
        board,
        List(unrelated).concat(generatedRows),
        hidden,
      ).toArray(),
    ).toEqual([
      ...unrelated,
      ...keys
        .filter((key) => !key.mirrored && !names.includes(key.name))
        .map(keyPath),
    ])
  })
})

async function controls(path: Path) {
  const keys = List((await generate(config.toJS())).keys)
  const board = { ...initialEditor.current.board, keys }
  let state = initialEditor.merge({
    current: { ...initialEditor.current, config, board },
    tool: initialEditor.tool.merge({ path, selection: List([path]) }),
  })
  let tree = initialTree
  const handlers = () =>
    treeHandlers(
      editorHandlers(
        state,
        (next) => {
          state = typeof next === 'function' ? next(state) : next
        },
        () => {},
      ),
      tree,
      (next) => {
        tree = typeof next === 'function' ? next(tree) : next
      },
    )
  return {
    handlers,
    get tree() {
      return tree
    },
    get selection() {
      return state.tool.selection
    },
  }
}

describe('Visibility controls', () => {
  it('opens the selection drawer and applies explicit modes while remembering what to show', async () => {
    const layer = await controls(zone)
    const id = JSON.stringify(zone)
    const click = (detail: number) =>
      layer
        .handlers()
        .visibility!.toggle({ detail } as React.MouseEvent<HTMLButtonElement>)
    const choose = (visibility: string) =>
      layer.handlers().visibility!.choose({
        currentTarget: { dataset: { visibility } },
      } as unknown as React.MouseEvent<HTMLButtonElement>)
    click(1)
    expect(layer.handlers().visibility?.expanded).toBe(true)
    expect(layer.handlers().visibility?.state).toBe('visible')
    choose('transparent')
    expect(layer.handlers().visibility?.expanded).toBe(false)
    expect(layer.handlers().visibility?.state).toBe('transparent')
    expect(layer.selection.toArray()).toEqual([zone])
    expect(layer.tree.faded.has(id)).toBe(true)
    click(1)
    choose('outline')
    expect(layer.handlers().visibility?.state).toBe('outline')
    expect(layer.tree.outlined.has(id)).toBe(true)
    expect(layer.tree.faded.has(id)).toBe(false)
    click(1)
    choose('hidden')
    expect(layer.handlers().visibility?.state).toBe('hidden')
    expect(layer.selection.isEmpty()).toBe(true)
    expect(layer.tree.hidden.has(id)).toBe(true)
    expect(layer.tree.outlined.has(id)).toBe(false)
    click(1)
    choose('visible')
    expect(layer.tree.hidden.has(id)).toBe(false)
    expect(layer.handlers().visibility).toBeUndefined()
  })

  it('can show a hidden keyboard by selecting its root again', async () => {
    const keyboard = ['keyboard']
    const layer = await controls(keyboard)
    layer
      .handlers()
      .visibility!.toggle({ detail: 2 } as React.MouseEvent<HTMLButtonElement>)
    expect(isHidden(layer.tree.hidden, zone)).toBe(true)
    expect(isHidden(layer.tree.hidden, ['outlines', 'plate'])).toBe(true)
    expect(layer.handlers().selection.toArray()).toEqual([keyboard])
    layer
      .handlers()
      .visibility!.toggle({ detail: 1 } as React.MouseEvent<HTMLButtonElement>)
    expect(layer.handlers().visibility?.expanded).toBe(true)
    layer
      .handlers()
      .visibility!.toggle({ detail: 2 } as React.MouseEvent<HTMLButtonElement>)
    expect(layer.handlers().visibility?.state).toBe('visible')
    expect(isHidden(layer.tree.hidden, zone)).toBe(false)
  })

  it('opens the layer drawer and closes it after choosing a visibility mode', async () => {
    const layer = await controls(zone)
    const path = JSON.stringify(zone)
    const event = {
      detail: 1,
      currentTarget: { dataset: { path, visibility: 'outline' } },
    } as unknown as React.MouseEvent<HTMLButtonElement>
    layer.handlers().toggleVisibility(event)
    expect(layer.handlers().drawer).toBe(path)
    layer.handlers().setVisibility(event)
    expect(layer.handlers().drawer).toBe('')
    expect(layer.handlers().visibility?.state).toBe('outline')
  })

  it('clears the remembered toolbar target after a different selection', async () => {
    const layer = await controls(zone)
    layer
      .handlers()
      .visibility!.toggle({ detail: 2 } as React.MouseEvent<HTMLButtonElement>)
    layer.handlers().select({
      currentTarget: { dataset: { path: JSON.stringify(marker) } },
    } as unknown as React.MouseEvent<HTMLButtonElement>)
    expect(layer.handlers().visibility?.state).toBe('visible')
    layer.handlers().track({} as HTMLElement)
    layer.handlers().select({
      altKey: true,
      currentTarget: { dataset: { path: JSON.stringify(marker) } },
    } as unknown as React.MouseEvent<HTMLButtonElement>)
    expect(layer.selection.isEmpty()).toBe(true)
    expect(layer.handlers().visibility).toBeUndefined()
    expect(isHidden(layer.tree.hidden, zone)).toBe(true)
  })
})
