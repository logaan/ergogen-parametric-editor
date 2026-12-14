import type { ChangeEvent, FocusEvent, KeyboardEvent, UIEvent } from 'react'
import type { Path } from '../models/tree'
import { selectionLevel } from '../models/hierarchy'
import type { Vector } from '../models/transform'
import type { Key } from '../models/design'

export type Scope =
  | 'key'
  | 'column'
  | 'row'
  | 'zone'
  | 'config'
  | 'units'
  | 'points'
  | 'outlines'
  | 'pcbs'
  | 'cases'
  | 'meta'
type Geometry = 'x' | 'y' | 'width' | 'height' | 'r'
type Transform = (key: Key, change: Partial<Pick<Key, Geometry>>) => void

function editGeometry(event: KeyboardEvent<HTMLInputElement>) {
  const input = event.currentTarget
  if (event.key === 'Escape') input.value = input.defaultValue
  if (event.key === 'Enter' || event.key === 'Escape') {
    event.preventDefault()
    input.blur()
  }
}

function syncEditorScroll(event: UIEvent<HTMLTextAreaElement>) {
  const editor = event.currentTarget
  const style = editor.parentElement?.style
  style?.setProperty('--inspector-scroll-x', -editor.scrollLeft + 'px')
  style?.setProperty('--inspector-scroll-y', -editor.scrollTop + 'px')
}

export function inspectionTarget(
  focus: Path,
  layer: Path | undefined,
  { x, y }: Vector,
) {
  const level = selectionLevel(focus, layer)
  return { level, center: level === 'key' ? undefined : { x, y } } as const
}

function geometryValue(selected: Key, field: string, value: number, center?: Vector) {
  if (center && (field === 'x' || field === 'y'))
    return selected[field] + value - center[field]
  return value
}

export function inspectorHandlers(
  selected: Key | undefined,
  transform: Transform,
  resetDraft: () => void,
  setDraft: (value: string) => void,
  apply: () => void,
  center?: Vector,
) {
  return {
    geometryBlur(event: FocusEvent<HTMLInputElement>) {
      const input = event.currentTarget
      const value = input.valueAsNumber
      if (
        !Number.isFinite(value) ||
        !input.validity.valid ||
        value === Number(input.defaultValue)
      ) {
        input.value = input.defaultValue
        return
      }
      if (!selected) return
      const field = input.name
      transform(selected, { [field]: geometryValue(selected, field, value, center) })
    },
    geometryKeyDown: editGeometry,
    resetDraft,
    draftChange(event: ChangeEvent<HTMLTextAreaElement>) {
      setDraft(event.currentTarget.value)
    },
    draftScroll: syncEditorScroll,
    apply,
  }
}
