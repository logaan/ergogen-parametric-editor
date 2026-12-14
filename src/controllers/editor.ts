import { layerSelection } from '../models/layerTree'
import { List, OrderedMap, Record } from 'immutable'
import type { ChangeEvent, Dispatch, MouseEvent, SetStateAction } from 'react'
import {
  editableKeys,
  keyPath,
  print,
  read,
  readValue,
  replace,
  type Board,
  type Config,
  type Key,
} from '../models/design'
import { section, type Geometry } from '../models/edit'
import {
  groupKeys, pointGroup, pointSelectionKeys, type PointDrag,
} from '../models/points'
import { ordered, write } from '../models/tree'
import {
  applyFields,
  changeKeys,
  focused,
  moveLayers,
  intended,
  movedKeys,
  selectedKeys,
  dragTargets,
} from '../models/selection'
import type { Path } from '../models/tree'
import type { Vector } from '../models/transform'
import { canonicalFocus, groupSelection, layerFocus, pointKeyPaths, pointsFocus, selectionLevel } from '../models/hierarchy'
import { add, samePath } from '../models/shapes'
import { templateFromHash, templates } from '../models/templates'
import { makeTool, type Tool, type ToolProps } from './tools'
import { workspacePath, type Workspace } from '../models/objects'
import { downloadDesign, openFile, saveFile, type DiskFile } from './files'
import { importDisk, importUpload } from './imports'
import { runEngine } from './runEngine'
import type { RenderReply } from './engineRequests'
import { assetsFor, hasExecutableCode, type Bundle, type Source } from '../models/imports'
import type { Scope } from './inspector'

type Document = Readonly<{
  config: Config
  name: string
  next?: Tool
  opened?: boolean
  disk?: DiskFile
  bundle?: Bundle
  source?: Source
  selected?: string
  movement?: Vector
  targets?: List<Key>
}>
type Snapshot = Document & Readonly<{ board: Board }>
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
  disk: undefined as DiskFile | undefined,
  savedConfig: undefined as Config | undefined,
  saving: false,
  saveError: '',
  current: { config: OrderedMap(), name: '', board: empty } as Snapshot,
  pending: null as Document | null,
  importPrompt: null as Document | null,
  reading: null as object | null,
  past: List<Snapshot>(),
  future: List<Snapshot>(),
  selected: '',
  scope: 'config' as Scope,
  draft: null as string | null,
  error: '',
  tool: makeTool(),
})()

export type Editor = typeof initialEditor
type Update = Dispatch<SetStateAction<Editor>>

export function openingDocument(
  name: string,
  text: string,
  disk?: DiskFile,
): Document {
  return { name, config: read(text), opened: true, disk }
}

function nativeAnchorClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
}

export function focusDiscard(button: HTMLButtonElement | null) {
  button?.focus({ preventScroll: true })
  button?.closest('.discard-strip')?.scrollIntoView({ block: 'start', inline: 'nearest' })
}

function layerPresent({ config, board }: Snapshot, path: Path) {
  if (path[0] === 'keyboard') return true
  if (path[0] === 'keys') return editableKeys(board.keys).some((key) => key.name === path[1])
  if (config.hasIn(path)) return true
  return path[0] === 'points' &&
    samePath(pointGroup(path).path, path) && !groupKeys(board, path).isEmpty()
}

function layerScope(path: Path): Scope {
  return pointGroup(path).scope === 'row' ? 'row' : selectionLevel(layerFocus(path))
}

function selectionName(
  doc: Document,
  selection: List<Path>,
  key?: Key,
) {
  return doc.next && !selection.size
    ? ''
    : (key?.name ?? '')
}

function resolveKeyLayers(board: Board, tool: Tool, selection: List<Path>, active: Path) {
  const names = selection.flatMap((path) =>
    path[0] === 'keys' ? [String(path[1])] : groupKeys(board, path).map(key => key.name),
  ).toOrderedSet()
  const focus = pointsFocus(active, selection)
  const keys = names.toList().map<Path>(name => ['keys', name])
  const scope: Scope = keys.isEmpty() ? 'config' : selectionLevel(focus)
  return {
    tool: tool.merge({ focus, selection: keys }),
    selected: names.last() ?? '',
    scope,
  }
}

function resolveSelection(state: Editor, doc: Document, current: Snapshot) {
  const { board } = current
  const tool = doc.next ?? makeTool()
  const selection = tool.selection.filter(path => layerPresent(current, path))
  const active = selection.findLast(path => path[0] === 'points')
  if (!tool.path.length && active) return resolveKeyLayers(board, tool, selection, active)
  const keys = editableKeys(board.keys)
  const key = keys.find(key => key.name === (doc.selected ?? state.selected)) ?? keys.first()
  const initial = !doc.next && key ? groupSelection(board, key, tool.focus) : selection
  return {
    tool: tool.set('selection', initial),
    selected: selectionName(doc, selection, key),
    scope: state.scope,
  }
}

function openedEditor(state: Editor, current: Snapshot, disk?: DiskFile) {
  return state.merge({
    disk,
    savedConfig: disk ? current.config : undefined,
    saving: false,
    saveError: '',
    current,
    tool: makeTool(),
    pending: null,
    draft: null,
    error: '',
    selected: '',
    scope: 'config',
    past: List<Snapshot>(),
    future: List<Snapshot>(),
  })
}

function completed(
  state: Editor,
  doc: Document,
  result: RenderReply,
) {
  const board: Board = {
    keys: List(result.keys),
    units: OrderedMap(result.units),
    resolved: result.canonical ? ordered(result.canonical) as Config : undefined,
    references: List(result.construction),
    gridSizes: OrderedMap(result.gridEntries),
    anchors: OrderedMap(result.anchors),
    mirrors: OrderedMap(result.mirrors),
    rotations: OrderedMap(result.rotations),
    pcb: result.pcb,
    shapes: result.shapes,
    outlines: OrderedMap(result.outlines),
  }
  const current = {
    name: doc.name,
    config: result.corrected
      ? (ordered(result.corrected) as Config)
      : doc.config,
    board,
    bundle: doc.opened ? doc.bundle : state.current.bundle,
  }
  if (doc.opened) return openedEditor(state, current, result.converted ? undefined : doc.disk)
  return state.merge({
    current,
    ...resolveSelection(state, doc, current),
    pending: null,
    draft: null,
    error: '',
    past: state.past.push(state.current).takeLast(50),
    future: List<Snapshot>(),
  })
}

function keepEmptySelection(doc: Document) {
  const path = doc.next?.path
  if (path?.[0] === 'keyboard') return true
  return path?.[0] === 'points' && (path.length === 1 || path[1] === 'key') && doc.config.hasIn(path)
}

function emptyZones(doc: Document) {
  const zones = doc.config.getIn(['points', 'zones'])
  return OrderedMap.isOrderedMap(zones) && zones.isEmpty()
}

function cleared(state: Editor, doc: Document) {
  return state.merge({
    current: { ...state.current, config: doc.config, name: doc.name, board: empty },
    pending: null,
    tool: keepEmptySelection(doc) ? doc.next! : makeTool(),
    selected: '',
    draft: null,
    scope: 'config',
    error: '',
    past: state.past.push(state.current),
    future: List<Snapshot>(),
  })
}

export function scheduleRender(state: Editor, update: Update, bundle?: Bundle) {
  const { pending, tool } = state
  if (!pending || !tool.edits || pending.opened) return renderBoard(pending, update, bundle)
  let stop: (() => void) | undefined
  const timer = setTimeout(() => { stop = renderBoard(pending, update, bundle) }, 200)
  return () => {
    clearTimeout(timer)
    stop?.()
  }
}

export function renderBoard(doc: Document | null, update: Update, bundle?: Bundle) {
  if (!doc) return
  const fail = (error: string) =>
    update((state) => {
      if (state.pending !== doc) return state
      const noPoints = error.includes('Input does not contain any points!')
      if (doc.opened && emptyZones(doc) && noPoints)
        return openedEditor(state, { name: doc.name, config: doc.config, board: empty, bundle: doc.bundle }, doc.disk)
      if (doc.next && noPoints && (!doc.next.selection.size || doc.next.path[0] === 'keyboard' || emptyZones(doc)))
        return cleared(state, doc)
      return state.merge({ pending: null, error })
    })
  const targets = doc.targets
  const multiple = targets && targets.map((key) => key.zone).toSet().size > 1
  const input = {
    config: doc.config.toJS(),
    source: doc.source,
    assets: assetsFor(doc.opened ? doc.bundle : bundle),
    targets: multiple
      ? targets.map(({ name, x, y, r }) => ({ name, x, y, r })).toArray()
      : [],
  }
  return runEngine<RenderReply>(
    { kind: 'render', input },
    () => new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
    (reply) => {
      if ('error' in reply) fail(reply.error)
      else update((state) => state.pending === doc ? completed(state, doc, reply) : state)
    },
    'Rendering timed out. Check the configuration and any custom JavaScript.',
  )
}

export function inspection(state: Editor) {
  const selected = editableKeys(state.current.board.keys).find(
    (key) => key.name === state.selected,
  )
  const scope =
    !selected && ['key', 'column', 'zone'].includes(state.scope)
      ? 'config'
      : state.scope
  const { tool, current } = state
  const targets = layerSelection(current.board, tool.selection, tool.focus)
  const active = targets.last() ?? tool.focus
  const path = active[0] === 'keyboard' ? [] : active
  const source = print(section(state.current.config, path, selected))
  return { selected, scope, path, targets, source, draft: state.draft ?? source }
}

function travel(state: Editor, direction: 'past' | 'future') {
  const target = state[direction].last()
  if (!target) return state
  const { path } = state.tool
  const selection = state.tool.selection.filter((p) => layerPresent(target, p))
  const next = layerPresent(target, path)
    ? path
    : workspacePath(target.config, (path[0] ?? 'keys') as Workspace)
  const other = direction === 'past' ? 'future' : 'past'
  return state
    .set(direction, state[direction].pop())
    .set(other, state[other].push(state.current))
    .merge({
      tool: makeTool({
        path: next,
        focus: samePath(next, path) ? state.tool.focus : pointsFocus(next, selection),
        selection,
      }),
      current: target,
      error: '',
      draft: null,
      pending: null,
    })
}

export function canUndo(state: Editor) {
  return !!state.past.size || !!state.tool.edits
}

export function savedToDisk(state: Editor) {
  return !!state.disk && state.savedConfig === state.current.config
}

async function writeBoard(state: Editor, update: Update) {
  const { disk, current, saving, pending } = state
  if (!disk || saving || pending || savedToDisk(state)) return
  update((prev) => prev.merge({ saving: true, saveError: '' }))
  try {
    const written = await saveFile(disk, current.config)
    update((prev) => prev.disk === disk
      ? prev.merge({ disk: written, savedConfig: current.config, saving: false })
      : prev)
  } catch (error) {
    const saveError = error instanceof Error ? error.message : String(error)
    update((prev) => prev.disk === disk
      ? prev.merge({ saving: false, saveError })
      : prev)
  }
}

export function editorHandlers(
  state: Editor,
  update: Update,
  resetView: () => void,
  requestDiscard?: (proceed: () => void, eligible?: (editor: Editor) => boolean) => void,
  adding = false,
  updateFile: Update = update,
) {
  const { current } = state
  const { draft, path, source, targets } = inspection(state)
  const patch = (changes: Partial<ReturnType<Editor['toObject']>>) =>
    update((prev) => prev.merge(changes))
  const fail = (error: unknown) => patch({ error: String(error) })
  function accept(proceed: () => void, preserveDraft = false, eligible?: (editor: Editor) => boolean) {
    if (draft === source && !state.tool.edits) {
      proceed()
      return
    }
    requestDiscard?.(() => {
      if (!preserveDraft) {
        update((prev) =>
          prev.merge({ draft: null, tool: prev.tool.set('edits', null) }),
        )
      }
      proceed()
    }, eligible)
  }
  function open(name: string, text: string, disk?: DiskFile) {
    try {
      const pending = openingDocument(name, text, disk)
      const load = () => patch({ pending, error: '' })
      if (adding) load()
      else accept(load, true)
    } catch (error) {
      fail(error)
    }
  }
  async function readInput(load: () => Promise<Document | undefined>) {
    const token = {}
    const eligible = (editor: Editor) => editor.reading === token
    const finish = (changes: Partial<ReturnType<Editor['toObject']>>) =>
      update((editor) => eligible(editor) ? editor.merge({ reading: null, ...changes }) : editor)
    patch({ reading: token, importPrompt: null, error: '' })
    try {
      const document = await load()
      if (!document) return finish({})
      const executable = hasExecutableCode(document.source, assetsFor(document.bundle))
      const stage = () => finish(executable ? { importPrompt: document } : { pending: document })
      if (adding) stage()
      else accept(stage, true, eligible)
    } catch (error) {
      finish({ error: String(error) })
    }
  }
  const { tool } = state
  function transform(key: Key, change: Geometry) {
    if (!editableKeys(current.board.keys).some(candidate => candidate.name === key.name)) return
    accept(() => {
      try {
        const next = changeKeys(
          current.config,
          current.board,
          tool.selection,
          key,
          change,
        )
        const alreadySelected = tool.selection.some(item => item[0] === 'keys' && item[1] === key.name)
        const selection = alreadySelected ? tool.selection : focused(tool.selection, ['keys', key.name])
        const targets = intended(
          selectedKeys(current.board, selection),
          key,
          change,
        )
        patch({
          selected: key.name,
          scope: alreadySelected ? state.scope : selectionLevel(tool.focus),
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
    })
  }
  const setTool = (value: Tool) => {
    const changed = !samePath(value.path, tool.path)
    const selection = changed
      ? focused(tool.selection, value.path)
      : value.selection
    patch({ tool: value.set('selection', selection), error: '' })
  }
  function applySelection(
    target: Pick<Tool, 'path' | 'selection' | 'focus'>,
    selected: string,
    scope: Scope,
  ) {
    patch({
      tool: makeTool({ ...target, pcbLayer: tool.pcbLayer }),
      selected,
      scope,
      draft: null,
      error: '',
    })
  }
  function choose(next: Path) {
    if (!next.length) return chooseKeys()
    const selection = focused(tool.selection, next)
    const focus = pointsFocus(next, selection)
    applySelection({ path: next, selection, focus }, state.selected, state.scope)
  }
  function chooseKeys() {
    const selection = keysSelection()
    const fromKeyLayout = !tool.path.length || tool.path[0] === 'points'
    const focus = fromKeyLayout ? canonicalFocus(tool.focus) : []
    applySelection({ path: [], selection, focus }, lastKeyName(selection), keysScope(selection))
  }
  function keysSelection() {
    if (!tool.path.length) return tool.selection
    if (tool.path[0] === 'points')
      return pointKeyPaths(current.board, tool.path, tool.selection)
    const primary = editableKeys(current.board.keys).find(key => key.name === state.selected)
    return primary ? groupSelection(current.board, primary, []) : List<Path>()
  }
  function keysScope(selection: List<Path>): Scope {
    if (selection.isEmpty()) return 'config'
    if (!tool.path.length) return state.scope
    return selectionLevel(layerFocus(tool.path))
  }
  function lastKeyName(selection: List<Path>) {
    return String(selection.last()?.[1] ?? '')
  }
  function selectionPath(selection: List<Path>, focus: Path) {
    if (!tool.path.length) return []
    const last = selection.last()
    if (last) return last
    if (tool.path[0] !== 'points') return tool.path.slice(0, 2)
    return focus.length ? focus : tool.path.slice(0, 1)
  }
  function selectMany(selection: List<Path>, level: Path) {
    const focus = canonicalFocus(level)
    const path = selectionPath(selection, focus)
    const selected = tool.path.length ? state.selected : lastKeyName(selection)
    const scope = selection.size ? selectionLevel(focus) : 'config'
    applySelection({ path, selection, focus }, selection.size ? selected : '', scope)
  }
  function selectLayers(selection: List<Path>, fallback: Path) {
    const path = selection.last() ?? fallback
    const focus = pointsFocus(path, selection)
    const key = path[0] === 'points' && selection.size
      ? pointSelectionKeys(current.board, path, selection).last()
      : undefined
    applySelection({ path, selection, focus }, key?.name ?? '', key ? layerScope(path) : 'config')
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
      reference: tool.reference && samePath(next, tool.reference.owner) ? tool.reference : undefined,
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
    update((prev) => prev.merge({
      pending: {
        name: current.name,
        config,
        next: target,
        selected,
        movement,
        targets,
      },
      error: '',
      tool: prev.tool.merge({ error: '', drag: undefined }),
    }))
  }
  function commit(config: Config, next: Path, fields = false) {
    try {
      const targets = tool.path.length ? tool.selection : layerSelection(current.board, tool.selection, tool.focus)
      const updated = fields
        ? applyFields(current.config, config, next, targets)
        : config
      change(updated, next, focused(targets, next))
    } catch (error) {
      patch({ pending: null, tool: tool.set('error', error instanceof Error ? error.message : String(error)) })
    }
  }
  function move(delta: Vector) {
    const previous = state.pending?.movement
    const movement = previous ? add(previous, delta) : delta
    const updated = moveLayers(current.config, current.board, tool.selection, tool.instance, movement)
    if (updated !== current.config || previous)
      change(updated, tool.path, tool.selection, state.selected, movement)
  }
  const pendingFields = tool.edits && state.pending?.next ? state.pending.config : undefined
  const tools: ToolProps = {
    pendingFields,
    config: current.config,
    board: current.board,
    path: tool.path,
    tool,
    setTool,
    choose(next) {
      const pending = state.pending
      if (!tool.edits || !pending?.next) return accept(() => choose(next))
      const selection = List([next])
      const target = makeTool({ path: next, selection, focus: pointsFocus(next, selection), pcbLayer: tool.pcbLayer })
      patch({ pending: { ...pending, next: target } })
    },
    commit(config, next, kind) {
      if (kind === 'fields') commit(config, next, true)
      else if (kind === 'rename' && pendingFields) {
        setTool(tool.set('edits', null))
        commit(config, next)
      } else accept(() => commit(config, next))
    },
  }
  return {
    tools,
    editReference(reference: import('../models/references').ReferenceTarget, show: () => void) {
      accept(() => {
        selectLayers(List([reference.owner]), reference.owner)
        update(previous => previous.setIn(['tool', 'reference'], reference))
        show()
      })
    },
    selectLayers(selection: List<Path>, fallback = tool.path.slice(0, 1), onAccepted?: () => void) {
      accept(() => {
        selectLayers(selection, fallback)
        onAccepted?.()
      })
    },
    change,
    selectMany(selection: List<Path>, focus = tool.focus, onAccepted?: () => void) {
      accept(() => {
        selectMany(selection, focus)
        onAccepted?.()
      })
    },
    move(delta: Vector) {
      if (tool.selection.size) accept(() => move(delta))
    },
    fail,
    accept,
    open,
    transform,
    resetDraft: () => patch({ draft: null, error: '' }),
    setDraft: (draft: string) => patch({ draft, error: '' }),
    apply() {
      try {
        const updated = path.length
          ? write(current.config, path, readValue(draft))
          : read(draft)
        const edited = applyFields(current.config, updated, path, targets)
        change(edited, tool.path, tool.selection, state.selected)
      } catch (error) {
        fail(error)
      }
    },
    onOpenFile: () => readInput(async () => {
      const file = await openFile()
      if (file) return importDisk(file)
    }),
    onTrustImport() {
      if (state.importPrompt) patch({ pending: state.importPrompt, importPrompt: null })
    },
    onCancelImport: () => patch({ importPrompt: null }),
    onDownload() {
      if (state.disk) return writeBoard(state, updateFile)
      return downloadDesign(current.name, current.config, current.bundle).catch(fail)
    },
    downloadCopy: () => downloadDesign(current.name, current.config, current.bundle).catch(fail),
    dismissSaveError: () => patch({ saveError: '' }),
    remove() {
      if (!state.selected) return
      accept(() => {
        const modified = selectedKeys(current.board, tool.selection).reduce(
          (config, key) => replace(config, [...keyPath(key), 'skip'], true),
          current.config,
        )
        change(modified, [], List<Path>())
      })
    },
    onChoose(event: MouseEvent<HTMLAnchorElement>) {
      if (nativeAnchorClick(event)) return
      const name = templateFromHash(event.currentTarget.hash)
      if (!name) return
      event.preventDefault()
      open(name, templates.get(name)!)
    },
    async onUpload(event: ChangeEvent<HTMLInputElement>) {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) await readInput(() => importUpload(file))
    },
    undo() {
      if (tool.edits) return patch({ pending: null, tool: tool.merge({ edits: null, error: '' }), error: '' })
      if (state.past.size) accept(() => update((prev) => travel(prev, 'past')))
    },
    redo() {
      if (state.future.size) accept(() => update((prev) => travel(prev, 'future')))
    },
  }
}
