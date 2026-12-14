import { List, OrderedMap, Record } from 'immutable'
import type { ChangeEvent, Dispatch, MouseEvent, SetStateAction } from 'react'
import {
  keyPath,
  print,
  read,
  replace,
  type Board,
  type Config,
  type Key,
} from '../models/design'
import { addZone, section, type Geometry } from '../models/edit'
import type { PointDrag } from '../models/points'
import { ordered } from '../models/tree'
import {
  applyFields,
  changeKeys,
  focused,
  moveItems,
  intended,
  movedKeys,
  selectedKeys,
  dragTargets,
} from '../models/selection'
import type { Path } from '../models/tree'
import type { Vector } from '../models/transform'
import { depth, groupSelection } from '../models/hierarchy'
import { samePath } from '../models/shapes'
import { templates } from '../models/templates'
import { makeTool, type Tool, type ToolProps } from './tools'
import { workspacePath, type Workspace } from '../models/objects'
import { download } from './files'
import type { Result } from './engine'
import type { Scope } from './inspector'

type Document = Readonly<{
  config: Config
  name: string
  next?: Tool
  opened?: boolean
  selected?: string
  movement?: Vector
  targets?: List<Key>
}>
type Snapshot = Document & Readonly<{ board: Board }>
const first = { config: read(templates.get('Absolem')!), name: 'Absolem' }
const empty: Board = {
  keys: List(),
  outlines: OrderedMap(),
  mirrors: OrderedMap(),
  rotations: OrderedMap(),
  anchors: OrderedMap(),
  units: OrderedMap(),
  shapes: { outlines: [], cases: [] },
  pcb: [],
}
export const initialEditor = Record({
  current: { ...first, board: empty } as Snapshot,
  pending: first as Document | null,
  past: List<Snapshot>(),
  future: List<Snapshot>(),
  selected: 'matrix_ring_home',
  scope: 'column' as Scope,
  draft: null as string | null,
  error: '',
  gallery: false,
  tool: makeTool({ selection: List<Path>([['keys', 'matrix_ring_home']]) }),
})()

export type Editor = typeof initialEditor
type Update = Dispatch<SetStateAction<Editor>>

function selectionName(
  doc: Document,
  selection: List<Path>,
  tool: Tool,
  key?: Key,
) {
  return doc.next && !selection.size && !tool.path.length
    ? ''
    : (key?.name ?? '')
}

function completed(
  state: Editor,
  doc: Document,
  result: Result & { corrected?: object },
) {
  const board: Board = {
    keys: List(result.keys),
    units: OrderedMap(result.units),
    anchors: OrderedMap(result.anchors),
    mirrors: OrderedMap(result.mirrors),
    rotations: OrderedMap(result.rotations),
    pcb: result.pcb,
    shapes: result.shapes,
    outlines: OrderedMap(result.outlines),
  }
  const loaded = doc.opened || doc === first
  const current = {
    name: doc.name,
    config: result.corrected
      ? (ordered(result.corrected) as Config)
      : doc.config,
    board,
  }
  const key =
    board.keys.find((key) => key.name === (doc.selected ?? state.selected)) ??
    board.keys.first()
  const tool = doc.next ?? makeTool()
  const selection = tool.selection.filter(
    (p) => p[0] !== 'keys' || board.keys.some((k) => k.name === p[1]),
  )
  const fallback =
    key && !tool.path.length
      ? groupSelection(board, key, tool.focus)
      : selection
  return state.merge({
    current,
    tool: tool.set('selection', !doc.next ? fallback : selection),
    pending: null,
    draft: null,
    error: '',
    selected: selectionName(doc, selection, tool, key),
    past: loaded
      ? List<Snapshot>()
      : state.past.push(state.current).takeLast(50),
    future: List<Snapshot>(),
  })
}

function cleared(state: Editor, doc: Document) {
  return state.merge({
    current: { config: doc.config, name: doc.name, board: empty },
    pending: null,
    tool: makeTool(),
    selected: '',
    draft: null,
    scope: 'config',
    error: '',
    past: state.past.push(state.current),
    future: List<Snapshot>(),
  })
}

export function renderBoard(doc: Document | null, update: Update) {
  if (!doc) return
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
    type: 'module',
  })
  const fail = (error: string) =>
    update((state) => {
      if (state.pending !== doc) return state
      if (
        doc.next &&
        !doc.next.selection.size &&
        error.includes('Input does not contain any points!')
      )
        return cleared(state, doc)
      return state.merge({ pending: null, error })
    })
  const timer = setTimeout(
    () => fail('Rendering timed out. Check the configuration.'),
    20000,
  )
  worker.onerror = (event) => fail(event.message || 'Unable to start Ergogen')
  worker.onmessage = ({ data }: { data: Result | { error: string } }) => {
    if ('error' in data) fail(data.error)
    else
      update((state) =>
        state.pending === doc ? completed(state, doc, data) : state,
      )
  }
  const targets = doc.targets
  const multiple = targets && targets.map((k) => k.zone).toSet().size > 1
  worker.postMessage({
    config: doc.config.toJS(),
    targets: multiple
      ? targets.map(({ name, x, y, r }) => ({ name, x, y, r })).toArray()
      : [],
  })
  return () => {
    clearTimeout(timer)
    worker.terminate()
  }
}

function scopePath(scope: Scope, selected?: Key) {
  if (scope === 'config') return []
  const depths: Partial<{ [name in Scope]: number }> = {
    key: 7,
    column: 5,
    zone: 3,
  }
  const depth = depths[scope]
  if (depth && selected) return keyPath(selected).slice(0, depth)
  return [scope]
}

export function inspection(state: Editor) {
  const selected = state.current.board.keys.find(
    (key) => key.name === state.selected,
  )
  const scope =
    !selected && ['key', 'column', 'zone'].includes(state.scope)
      ? 'config'
      : state.scope
  const path = scopePath(scope, selected)
  const source = print(section(state.current.config, path, selected))
  return { selected, scope, path, source, draft: state.draft ?? source }
}

function travel(state: Editor, direction: 'past' | 'future') {
  const target = state[direction].last()
  if (!target) return state
  const { path } = state.tool
  const next = target.config.hasIn(path)
    ? path
    : workspacePath(target.config, (path[0] ?? 'keys') as Workspace)
  const other = direction === 'past' ? 'future' : 'past'
  return state
    .set(direction, state[direction].pop())
    .set(other, state[other].push(state.current))
    .merge({
      tool: makeTool({
        path: next,
        focus: state.tool.focus,
        selection: state.tool.selection.filter((p) =>
          p[0] === 'keys'
            ? target.board.keys.some((k) => k.name === p[1])
            : target.config.hasIn(p),
        ),
      }),
      current: target,
      error: '',
      draft: null,
      pending: null,
    })
}

export function editorHandlers(
  state: Editor,
  update: Update,
  resetView: () => void,
) {
  const { current } = state
  const { draft, path, source } = inspection(state)
  const patch = (changes: Partial<ReturnType<Editor['toObject']>>) =>
    update((prev) => prev.merge(changes))
  const fail = (error: unknown) =>
    patch({ error: String(error), gallery: false })
  const accept = () =>
    (draft === source && !state.tool.edits) ||
    window.confirm('Discard unapplied edits?')
  function submit(build: () => Config, opened?: string) {
    try {
      patch({
        pending: {
          config: build(),
          name: opened ?? current.name,
          opened: !!opened,
        },
        error: '',
        gallery: false,
      })
    } catch (error) {
      fail(error)
    }
  }
  function open(name: string, text: string) {
    if (!accept()) return
    submit(() => read(text), name)
    patch({ selected: '', scope: 'column' })
    resetView()
  }
  const { tool } = state
  function transform(key: Key, change: Geometry) {
    if (!accept()) return
    try {
      const next = changeKeys(
        current.config,
        current.board,
        tool.selection,
        key,
        change,
      )
      const selection = focused(tool.selection, ['keys', key.name])
      const targets = intended(
        selectedKeys(current.board, selection),
        key,
        change,
      )
      patch({
        selected: key.name,
        scope: scopeFor(tool.focus),
        pending: {
          config: next,
          name: current.name,
          targets,
          next: makeTool({ selection, focus: tool.focus }),
        },
        error: '',
      })
    } catch (error) {
      fail(error)
    }
  }
  const setTool = (value: Tool) => {
    const changed = !samePath(value.path, tool.path)
    const selection = changed
      ? focused(tool.selection, value.path)
      : value.selection
    patch({ tool: value.set('selection', selection), error: '' })
  }
  const choose: ToolProps['choose'] = (next) => {
    if (!accept()) return
    if (next[0] !== tool.path[0]) resetView()
    const dest = next.length ? next : ['keys', state.selected]
    const primary = current.board.keys.find((k) => k.name === state.selected)
    const selection = next.length
      ? focused(tool.selection, dest)
      : primary
        ? groupSelection(current.board, primary, [])
        : List<Path>()
    patch({
      tool: makeTool({
        path: next,
        focus:
          next[0] === 'points'
            ? next.slice(0, next.length === 7 ? 5 : next.length === 5 ? 3 : 1)
            : [],
        selection,
        pcbLayer: tool.pcbLayer,
      }),
      error: '',
      draft: null,
    })
  }
  function scopeFor(focus: Path): Scope {
    if (depth(focus) === 3) return 'zone'
    return depth(focus) === 5 ? 'column' : 'key'
  }
  function selectMany(selection: List<Path>, focus = tool.focus) {
    if (!accept()) return
    const last = selection.last()
    const key = !tool.path.length
    const parent = tool.path.slice(0, tool.path[0] === 'points' ? 1 : 2)
    const path = key
      ? []
      : (last ?? (tool.path[0] === 'points' && focus.length ? focus : parent))
    patch({
      tool: makeTool({ path, selection, focus, pcbLayer: tool.pcbLayer }),
      selected: key ? String(last?.[1] ?? '') : state.selected,
      scope: selection.size ? scopeFor(focus) : 'config',
      draft: null,
      error: '',
    })
  }
  function change(
    config: Config,
    next: Path,
    selection: List<Path>,
    selected?: string,
    movement?: Vector,
  ) {
    const target = makeTool({
      path: next,
      selection,
      focus: next[0] === tool.path[0] ? tool.focus : [],
      pcbLayer: tool.pcbLayer,
      instance: samePath(next, tool.path) ? tool.instance : 0,
    })
    const targets = movement
      ? movedKeys(current.board, next, selection, movement)
      : dragTargets(
          current.board,
          next,
          selection,
          tool.drag as PointDrag | undefined,
        )
    patch({
      pending: {
        name: current.name,
        config,
        next: target,
        selected,
        movement,
        targets,
      },
      error: '',
      tool: tool.merge({ error: '', drag: undefined }),
    })
  }
  const commit: ToolProps['commit'] = (config, next) => {
    if (tool.edits && config !== tool.edits && !accept()) return
    const updated =
      config === tool.edits
        ? applyFields(current.config, config, next, tool.selection)
        : config
    change(updated, next, focused(tool.selection, next))
  }
  function move(delta: Vector) {
    if (!accept()) return
    const previous = state.pending?.movement
    const movement = {
      x: (previous?.x ?? 0) + delta.x,
      y: (previous?.y ?? 0) + delta.y,
    }
    const updated = moveItems(
      current.config,
      current.board,
      tool.selection,
      tool.instance,
      movement,
    )
    if (updated !== current.config || previous)
      change(updated, tool.path, tool.selection, state.selected, movement)
  }
  const tools: ToolProps = {
    config: current.config,
    board: current.board,
    path: tool.path,
    tool,
    setTool,
    choose,
    commit,
  }
  return {
    tools,
    change,
    selectMany,
    move,
    fail,
    accept,
    transform,
    setScope(scope: Scope) {
      if (accept()) patch({ scope, draft: null, error: '' })
    },
    setDraft: (draft: string) => patch({ draft, error: '' }),
    apply() {
      try {
        const value = read(draft)
        const updated = path.length
          ? replace(current.config, path, value)
          : value
        const fields = selectedKeys(current.board, tool.selection).map((k) =>
          keyPath(k).slice(0, path.length),
        )
        const sameScope = path[0] === 'points' && path[1] === 'zones'
        const edited = sameScope
          ? applyFields(current.config, updated, path, fields)
          : updated
        change(edited, [], tool.selection, state.selected)
      } catch (error) {
        fail(error)
      }
    },
    onDownload() {
      download(current.name, current.config)
    },
    add() {
      if (!accept()) return
      const zone = addZone(current.config, current.board.keys)
      patch({ selected: zone.name, scope: 'zone', draft: null })
      submit(() => zone.config)
      resetView()
    },
    remove() {
      if (!accept() || !state.selected) return
      const modified = selectedKeys(current.board, tool.selection).reduce(
        (config, key) => replace(config, [...keyPath(key), 'skip'], true),
        current.config,
      )
      change(modified, [], List<Path>())
    },
    onNew: () => patch({ gallery: true }),
    onClose: () => patch({ gallery: false }),
    onChoose(event: MouseEvent<HTMLButtonElement>) {
      const name = event.currentTarget.dataset.name!
      open(name, templates.get(name)!)
    },
    async onUpload(event: ChangeEvent<HTMLInputElement>) {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (!file) return
      try {
        open(file.name.replace(/\.(ya?ml|json)$/i, ''), await file.text())
      } catch (error) {
        fail(error)
      }
    },
    undo() {
      if (accept()) update((prev) => travel(prev, 'past'))
    },
    redo() {
      if (accept()) update((prev) => travel(prev, 'future'))
    },
  }
}
