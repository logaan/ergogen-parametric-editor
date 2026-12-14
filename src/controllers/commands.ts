import { OrderedMap, Record } from 'immutable'
import type {
  ChangeEvent,
  Dispatch,
  KeyboardEvent,
  MouseEvent,
  SetStateAction,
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
  return actions
    .map((action) => {
      const label = normalize(action.label)
      const group = normalize(action.group)
      const match = words.reduce(
        (total, word) =>
          total + Math.min(score(word, label), 5 + score(word, group)),
        0,
      )
      return { action, match }
    })
    .filter((item) => Number.isFinite(item.match))
    .sort(
      (a, b) =>
        a.match - b.match ||
        Number(!!a.action.disabled) - Number(!!b.action.disabled),
    )
    .map((item) => item.action)
}

function shortcuts(actions: Action[]) {
  return actions.reduce((sections, action) => {
    if (!action.shortcut) return sections
    return sections.update(action.group, [], (entries) => [...entries, action])
  }, OrderedMap<string, Action[]>())
}

function selection(results: Action[], index: number) {
  if (results[index] && !results[index].disabled) return index
  return results.findIndex((action) => !action.disabled)
}

export function commandHandlers(
  state: CommandsState,
  setState: Dispatch<SetStateAction<CommandsState>>,
  actions: Action[],
  execute: (id: string) => void,
  back: () => void,
) {
  const results = searchActions(actions, state.query)
  const index = selection(results, state.index)

  function run(action: Action | undefined) {
    if (!action || action.disabled) return
    execute(action.id)
  }

  function move(input: HTMLInputElement, direction: number) {
    const enabled = results.flatMap((action, position) =>
      action.disabled ? [] : [position],
    )
    if (!enabled.length) return
    const current = enabled.indexOf(index)
    const next =
      enabled[(current + direction + enabled.length) % enabled.length]
    setState((value) => value.set('index', next))
    input
      .closest('.commands-page')
      ?.querySelector('#command-option-' + next)
      ?.scrollIntoView({ block: 'nearest' })
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      move(event.currentTarget, event.key === 'ArrowUp' ? -1 : 1)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      run(results[index])
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation()
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!event.repeat) back()
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const query = event.currentTarget.value
    setState((value) => value.merge({ query, index: 0 }))
    event.currentTarget
      .closest('.commands-page')
      ?.querySelector('#command-results')
      ?.scrollTo(0, 0)
  }

  function onChoose(event: MouseEvent<HTMLButtonElement>) {
    const id = event.currentTarget.dataset.action
    run(results.find((action) => action.id === id))
  }

  return {
    results,
    index,
    groups: shortcuts(actions),
    onKeyDown,
    onSearchKey,
    onChange,
    onBack: back,
    onChoose,
  }
}
