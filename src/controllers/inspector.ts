import type { ChangeEvent, FocusEvent, KeyboardEvent, UIEvent } from 'react'
import type { Path } from '../models/tree'
import { depth } from '../models/hierarchy'
import type { Vector } from '../models/transform'
import type { Key } from '../models/design'

export type Scope =
  | 'key'
  | 'column'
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

function selectionLevel(focus: Path, layer?: Path): 'key' | 'zone' | 'column' {
  const size = layer?.length ?? depth(focus)
  if (size === 3) return 'zone'
  if (size === 5) return 'column'
  return 'key'
}

export function inspectionTarget(
  focus: Path,
  layer: Path | undefined,
  { x, y }: Vector,
) {
  const level = selectionLevel(focus, layer)
  return { level, center: level === 'key' ? undefined : { x, y } } as const
}

export function inspectorHandlers(
  selected: Key | undefined,
  transform: Transform,
  setScope: (scope: Scope) => void,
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
      const target =
        center && (field === 'x' || field === 'y')
          ? selected[field] + value - center[field]
          : value
      transform(selected, { [field]: target })
    },
    geometryKeyDown: editGeometry,
    scopeChange(event: ChangeEvent<HTMLSelectElement>) {
      setScope(event.currentTarget.value as Scope)
    },
    draftChange(event: ChangeEvent<HTMLTextAreaElement>) {
      setDraft(event.currentTarget.value)
    },
    draftScroll: syncEditorScroll,
    apply,
  }
}
