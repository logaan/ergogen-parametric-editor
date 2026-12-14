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
import { addZone, transformKey, section, type Geometry } from '../models/edit'
import { templates } from '../models/templates'
import { download } from './files'
import type { Result } from './engine'
import type { Scope } from './inspector'

type Document = Readonly<{ config: Config; name: string }>
type Snapshot = Document & Readonly<{ board: Board }>
const first = { config: read(templates.get('Absolem')!), name: 'Absolem' }
const empty: Board = { keys: List(), outlines: OrderedMap() }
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
})()

type Editor = typeof initialEditor
type Update = Dispatch<SetStateAction<Editor>>

function completed(state: Editor, doc: Document, result: Result) {
  const board: Board = {
    keys: List(result.keys),
    outlines: OrderedMap(result.outlines),
  }
  const loaded =
    doc.name !== state.current.name || !state.current.board.keys.size
  const current = { ...doc, board }
  const key =
    board.keys.find((key) => key.name === state.selected) ?? board.keys.first()
  return state.merge({
    current,
    pending: null,
    draft: null,
    error: '',
    selected: key?.name ?? '',
    past: loaded
      ? List<Snapshot>()
      : state.past.push(state.current).takeLast(50),
    future: List<Snapshot>(),
  })
}

export function renderBoard(doc: Document | null, update: Update) {
  if (!doc) return
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
    type: 'module',
  })
  const fail = (error: string) =>
    update((state) => state.merge({ pending: null, error }))
  const timer = setTimeout(
    () => fail('Rendering timed out. Check the configuration.'),
    20000,
  )
  worker.onerror = (event) => fail(event.message || 'Unable to start Ergogen')
  worker.onmessage = ({ data }: { data: Result | { error: string } }) => {
    if ('error' in data) fail(data.error)
    else update((state) => completed(state, doc, data))
  }
  worker.postMessage(doc.config.toJS())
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
  const other = direction === 'past' ? 'future' : 'past'
  return state
    .set(direction, state[direction].pop())
    .set(other, state[other].push(state.current))
    .merge({ current: target, error: '', draft: null, pending: null })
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
    draft === source || window.confirm('Discard unapplied YAML edits?')
  function submit(build: () => Config, name = current.name) {
    try {
      patch({ pending: { config: build(), name }, error: '', gallery: false })
    } catch (error) {
      fail(error)
    }
  }
  function open(name: string, text: string) {
    if (!accept()) return
    submit(() => read(text), name)
    patch({ selected: '', scope: 'key' })
    resetView()
  }
  function transform(key: Key, change: Geometry) {
    if (!accept()) return
    patch({ selected: key.name, scope: 'key' })
    submit(() => transformKey(current.config, key, change))
  }
  return {
    transform,
    select(key?: Key) {
      if (accept())
        patch({
          selected: key?.name ?? '',
          scope: key ? 'key' : 'config',
          draft: null,
          error: '',
        })
    },
    setScope(scope: Scope) {
      if (accept()) patch({ scope, draft: null, error: '' })
    },
    setDraft: (draft: string) => patch({ draft, error: '' }),
    apply: () =>
      submit(() =>
        path.length ? replace(current.config, path, read(draft)) : read(draft),
      ),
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
      const key = current.board.keys.find((k) => k.name === state.selected)
      if (key)
        submit(() => replace(current.config, [...keyPath(key), 'skip'], true))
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
