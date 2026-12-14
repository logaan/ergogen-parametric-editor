import type { ChangeEvent, FocusEvent, KeyboardEvent, UIEvent } from 'react'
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

export function inspectorHandlers(
  selected: Key | undefined,
  transform: Transform,
  setScope: (scope: Scope) => void,
  setDraft: (value: string) => void,
  apply: () => void,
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
      if (selected) transform(selected, { [input.name]: value })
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
