import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import type { Operation, ReferenceTarget } from '../models/references'
import type { editorHandlers } from './editor'

const transforms = ':scope > .anchor-step > .anchor-transforms > .anchor-transform-fields > '

const controls: Record<Operation, string> = {
  ref: '.anchor-reference select',
  aggregate: '.anchor-step select',
  shift: transforms + '.anchor-axes input[data-axis="0"]',
  orient: transforms + '.anchor-angle:first-child :is(select, input)',
  rotate: transforms + '.anchor-axes + .anchor-angle :is(input, select)',
  affect: transforms + '.placement-buttons input[name="x"]',
  resist: transforms + '.placement-buttons input[data-key="resist"]',
  distance: 'input[data-key="distance"]',
  'zone rotation': 'input[data-key="rotate"]',
}

export function referenceEditing(editor: ReturnType<typeof editorHandlers>, show: () => void) {
  function open(event: MouseEvent<SVGGElement> | KeyboardEvent<SVGGElement>) {
    event.preventDefault()
    event.stopPropagation()
    const target = JSON.parse(event.currentTarget.dataset.reference!) as ReferenceTarget
    editor.editReference(target, () => {
      show()
      requestAnimationFrame(() => {
        const panel = document.querySelector('.reference-editor')
        const control = panel?.querySelector<HTMLElement>(controls[target.operation])
        control?.focus()
        if (control instanceof HTMLInputElement && control.type === 'text') control.select()
      })
    })
  }
  return {
    open,
    down(event: PointerEvent<SVGGElement>) {
      if (event.button === 0) event.stopPropagation()
    },
    key(event: KeyboardEvent<SVGGElement>) {
      if (event.key === 'Enter' || event.key === ' ') open(event)
    },
  }
}
