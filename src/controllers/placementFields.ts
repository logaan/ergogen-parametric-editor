import { List } from 'immutable'
import type { ChangeEvent, MouseEvent } from 'react'
import { initialPlacement, matchFrom, matchText } from '../models/placement'
import type { Config } from '../models/design'
import { write, type Path } from '../models/tree'
import { fieldPath } from './anchorFields'
import type { ToolProps } from './tools'

type Click = MouseEvent<HTMLButtonElement>
type Input = ChangeEvent<HTMLInputElement | HTMLSelectElement>

export function placementHandlers(
  { board, tool, setTool }: ToolProps,
  config: Config,
) {
  const first = board.keys.first()?.name ?? ''
  function update(next: Config) {
    setTool(tool.merge({ edits: next, error: '', anchorPick: null }))
  }
  function edit(path: Path, value: unknown) {
    update(write(config, path, value))
  }
  return {
    onUseResolved(event: Click) {
      const path = fieldPath(event)
      const value = board.resolved?.getIn(path)
      if (value !== undefined) edit(path, value)
    },
    onKind(event: Input) {
      const path = fieldPath(event)
      const value = initialPlacement(event.currentTarget.value, first)
      if (value === undefined) update(config.deleteIn(path))
      else edit(path, value)
    },
    onRule(event: Input) {
      const path = fieldPath(event)
      const previous = matchFrom(config.getIn(path))
      const input = event.currentTarget
      const name = input.name
      const value = input.type === 'checkbox' ? (input as HTMLInputElement).checked : input.value
      edit(path, matchText({ ...previous, [name]: value }))
    },
    onAddRule(event: Click) {
      const path = fieldPath(event)
      const group = config.getIn(path)
      if (List.isList(group))
        edit(path, group.push(event.currentTarget.dataset.kind === 'group' ? List([first]) : first))
    },
    onRemove(event: Click) {
      update(config.deleteIn(fieldPath(event)))
    },
  }
}

export type PlacementHandlers = ReturnType<typeof placementHandlers>
