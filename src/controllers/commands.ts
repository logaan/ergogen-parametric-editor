import { OrderedMap, Record } from 'immutable'
import type {
  ChangeEvent, Dispatch, KeyboardEvent, MouseEvent, SetStateAction, SyntheticEvent,
} from 'react'

export type Action = {
  id: string
  label: string
  group: string
  shortcut?: string
  disabled?: boolean
}

const createCommands = Record({
  mode: '' as '' | 'help' | 'search',
  query: '',
  index: 0,
})

export const initialCommands = createCommands()
export type CommandsState = typeof initialCommands

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

function score(needle: string, text: string) {
  if (needle === text) return 0
  if (text.startsWith(needle)) return 1
  const substring = text.indexOf(needle)
  if (substring >= 0) return 2 + substring / 100
  let cursor = -1
  let gaps = 0
  for (const character of needle) {
    const next = text.indexOf(character, cursor + 1)
    if (next < 0) return Infinity
    gaps += next - cursor - 1
    cursor = next
  }
  return 4 + gaps / 100
}

export function searchActions(actions: Action[], query: string): Action[] {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean)
  if (!words.length) return actions
  return actions.map(action => {
    const label = normalize(action.label)
    const group = normalize(action.group)
    const match = words.reduce((total, word) => total + Math.min(score(word, label), 5 + score(word, group)), 0)
    return { action, match }
  }).filter(item => Number.isFinite(item.match))
    .sort((a, b) => a.match - b.match || Number(!!a.action.disabled) - Number(!!b.action.disabled))
    .map(item => item.action)
}

function shortcuts(actions: Action[]) {
  return actions.reduce((sections, action) => {
    if (!action.shortcut) return sections
    return sections.update(action.group, [], entries => [...entries, action])
  }, OrderedMap<string, Action[]>())
}

function selection(results: Action[], index: number) {
  if (results[index] && !results[index].disabled) return index
  return results.findIndex(action => !action.disabled)
}

export function commandHandlers(
  state: CommandsState,
  setState: Dispatch<SetStateAction<CommandsState>>,
  actions: Action[],
  execute: (id: string) => void,
) {
  const results = searchActions(actions, state.query)
  const index = selection(results, state.index)

  function dialogRef(dialog: HTMLDialogElement | null) {
    if (!dialog || dialog.open) return
    dialog.showModal()
    dialog.querySelector('input')?.focus()
  }

  function closeDialog(source: Element) {
    source.closest('dialog')?.close()
    setState(initialCommands)
  }

  function run(source: Element, action: Action | undefined) {
    if (!action || action.disabled) return
    closeDialog(source)
    execute(action.id)
  }

  function move(dialog: HTMLDialogElement, direction: number) {
    const enabled = results.flatMap((action, position) => action.disabled ? [] : [position])
    if (!enabled.length) return
    const current = enabled.indexOf(index)
    const next = enabled[(current + direction + enabled.length) % enabled.length]
    setState(value => value.set('index', next))
    dialog.querySelector('#command-option-' + next)?.scrollIntoView({ block: 'nearest' })
  }

  function onSearchKey(event: KeyboardEvent<HTMLDialogElement>) {
    const dialog = event.currentTarget
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      move(dialog, event.key === 'ArrowUp' ? -1 : 1)
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      run(dialog, results[index])
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      closeDialog(event.currentTarget)
      return
    }
    if (state.mode === 'search' && !event.nativeEvent.isComposing) onSearchKey(event)
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const query = event.currentTarget.value
    setState(value => value.merge({ query, index: 0 }))
    event.currentTarget.closest('dialog')?.querySelector('#command-results')?.scrollTo(0, 0)
  }

  function onClose(event: MouseEvent<HTMLButtonElement> | SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    closeDialog(event.currentTarget)
  }

  function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) closeDialog(event.currentTarget)
  }

  function onChoose(event: MouseEvent<HTMLButtonElement>) {
    const id = event.currentTarget.dataset.action
    run(event.currentTarget, results.find(action => action.id === id))
  }

  return {
    results, index, groups: shortcuts(actions), dialogRef,
    onKeyDown, onChange, onClose, onBackdrop, onChoose,
  }
}
