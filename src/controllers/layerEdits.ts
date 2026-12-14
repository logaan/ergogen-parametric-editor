import { List, Record } from 'immutable'
import type { DragEvent, FocusEvent, KeyboardEvent, MouseEvent } from 'react'
import { dropAllowed, editableLayer, renameLayer, reorderLayers } from '../models/layerEdits'
import { samePath } from '../models/shapes'
import type { Path } from '../models/tree'
import type { editorHandlers } from './editor'

export const initialLayerEdit = Record({
  editing: '',
  error: '',
  moving: List<Path>(),
  target: '',
  after: false,
})()

type Edit = typeof initialLayerEdit
type Drag = DragEvent<HTMLButtonElement>

function pathOf(element: HTMLElement): Path {
  return JSON.parse(element.dataset.path!)
}

function belowMiddle(event: Drag) {
  const rect = event.currentTarget.getBoundingClientRect()
  return event.clientY >= rect.top + rect.height / 2
}

export function layerEdits(
  editor: ReturnType<typeof editorHandlers>,
  selection: List<Path>,
  state: Edit,
  set: (edit: Edit) => void,
) {
  const { config, pendingFields, commit } = editor.tools
  const reset = () => set(initialLayerEdit)

  function begin(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget
    if (!editableLayer(config, pathOf(button))) return
    set(initialLayerEdit.set('editing', button.dataset.path!))
  }

  function finish(input: HTMLInputElement) {
    const name = input.value.trim()
    if (name === input.defaultValue) return reset()
    const path = pathOf(input)
    try {
      const next = renameLayer(pendingFields ?? config, path, name)
      reset()
      commit(next, [...path.slice(0, -1), name], 'rename')
    } catch (error) {
      set(state.set('error', error instanceof Error ? error.message : String(error)))
      input.focus()
    }
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') reset()
    if (event.key === 'Enter') finish(event.currentTarget)
  }

  function start(event: Drag) {
    const path = pathOf(event.currentTarget)
    const moving = selection.some(item => samePath(item, path)) ? selection : List([path])
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(path.at(-1)))
    set(initialLayerEdit.set('moving', moving))
  }

  function over(event: Drag) {
    if (!dropAllowed(config, state.moving, pathOf(event.currentTarget))) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const target = event.currentTarget.dataset.path!
    const after = belowMiddle(event)
    if (target !== state.target || after !== state.after) set(state.merge({ target, after }))
  }

  function drop(event: Drag) {
    event.preventDefault()
    const result = reorderLayers(config, state.moving, pathOf(event.currentTarget), belowMiddle(event))
    reset()
    if (result) editor.accept(() => editor.change(result.config, result.selection.last()!, result.selection))
  }

  return {
    state, begin, keyDown, start, over, drop, reset,
    focus: (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select(),
    blur: (event: FocusEvent<HTMLInputElement>) => finish(event.currentTarget),
    leave: (event: Drag) => {
      if (state.target !== event.currentTarget.dataset.path) return
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
      set(state.set('target', ''))
    },
  }
}
