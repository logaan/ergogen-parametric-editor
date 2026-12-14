import { Record } from 'immutable'
import type { ChangeEvent, KeyboardEvent, MouseEvent } from 'react'
import { expressionNames, expressionQuery } from '../models/expressions'
import type { Board, Config } from '../models/design'

const draft = Record({
  id: '', value: '', start: 0, end: 0, query: '', index: 0,
  left: 0, top: 0, above: false,
})
export type Completion = ReturnType<typeof draft> | null

const shortcuts = new Map<string, 1 | -1 | 'accept' | 'cancel'>([
  ['ArrowDown', 1], ['ArrowUp', -1], ['Meta+n', 1], ['Meta+p', -1],
  ['Enter', 'accept'], ['Tab', 'accept'], ['Escape', 'cancel'],
])

export function completionAction(event: Pick<KeyboardEvent, 'key' | 'metaKey'>) {
  return shortcuts.get(event.metaKey ? 'Meta+' + event.key.toLowerCase() : event.key)
}

function position(input: HTMLInputElement) {
  const rect = input.getBoundingClientRect()
  const below = window.innerHeight - rect.bottom
  const above = below < 245 && rect.top > below
  return {
    above,
    left: Math.max(6, Math.min(rect.left, window.innerWidth - 270)),
    top: above ? rect.top - 4 : rect.bottom + 4,
  }
}

export function trackCompletion(current: Completion, set: (next: Completion) => void) {
  if (!current) return
  const input = document.getElementById(current.id) as HTMLInputElement | null
  if (!input) return set(null)
  const update = () => set(current.merge(position(input)))
  const panel = input.closest('.details-content')
  panel?.addEventListener('scroll', update, true)
  window.addEventListener('resize', update)
  return () => {
    panel?.removeEventListener('scroll', update, true)
    window.removeEventListener('resize', update)
  }
}

export function completionHandlers(
  current: Completion,
  set: (next: Completion) => void,
  config: Config,
  board: Board,
) {
  const items = current && expressionNames(config, board.units, current.query)
  function change(event: ChangeEvent<HTMLElement>) {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.hasAttribute('data-expression')) return
    if (!input.value.includes('@')) {
      if (current) set(null)
      return
    }
    event.stopPropagation()
    const token = expressionQuery(input.value, input.selectionStart ?? 0)
    if (token && input.value.indexOf('@') === input.value.lastIndexOf('@'))
      set(draft({ ...token, id: input.id, value: input.value, ...position(input) }))
  }
  function cancel() {
    if (!current) return
    const input = document.getElementById(current.id) as HTMLInputElement | null
    if (input) input.setRangeText('', current.start, current.end, 'end')
    set(null)
  }
  function insert(name: string) {
    if (!current) return
    const input = document.getElementById(current.id) as HTMLInputElement
    input.setRangeText(name, current.start, current.end, 'end')
    set(null)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function choose(event: MouseEvent<HTMLElement>) {
    event.preventDefault()
    insert(event.currentTarget.dataset.name!)
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!current || !items || event.nativeEvent.isComposing) return
    const action = completionAction(event)
    if (!action) return
    event.preventDefault()
    event.stopPropagation()
    if (action === 'cancel' || !items.size) return cancel()
    if (action === 'accept') return insert(items.get(current.index)!.name)
    set(current.set('index', (current.index + action + items.size) % items.size))
  }
  return { current, items, change, keyDown, cancel, choose }
}

export function revealOption(option: HTMLElement | null) {
  option?.scrollIntoView({ block: 'nearest' })
}
