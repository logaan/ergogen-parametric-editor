import { Record, type List } from 'immutable'
import type { Dispatch, KeyboardEvent, MouseEvent, SetStateAction } from 'react'
import type { Key } from '../models/design'
import { isKeyDefaults, type Path } from '../models/tree'
import type { DetailsTab } from '../view/Details'
import { workspaces, type Workspace } from '../models/objects'

export const initialDetails = Record({
  tab: 'properties' as DetailsTab,
  visible: true,
})()

type Panel = typeof initialDetails

export function detailHandlers(
  panel: Panel,
  update: Dispatch<SetStateAction<Panel>>,
) {
  function onTab(event: MouseEvent<HTMLButtonElement>) {
    const tab = event.currentTarget.dataset.tab as DetailsTab
    update((previous) => previous.set('tab', tab))
  }
  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'),
    )
    const index = tabs.findIndex((button) => button.dataset.tab === panel.tab)
    const positions: { [key: string]: number } = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    const target = tabs[positions[event.key]]
    if (!target) return
    event.preventDefault()
    event.stopPropagation()
    target.focus()
    target.click()
  }
  return {
    onTab,
    onTabKeyDown,
    toggle: () =>
      update((previous) => previous.set('visible', !previous.visible)),
    showProperties: () => update(initialDetails),
  }
}

function keyDefaultsLabel(path: Path) {
  const scope = path[4] ?? path[2] ?? 'Points'
  return 'Key defaults · ' + scope
}

function pointLabel(path: Path, selected?: Key) {
  if (isKeyDefaults(path)) return keyDefaultsLabel(path)
  if (path.at(-1) === 'mirror')
    return path.length > 2 ? 'Mirror · ' + path[2] : 'Mirror'
  if (path.length === 7)
    return (
      (selected?.helper ? 'Helper · ' : 'Key · ') + (selected?.name ?? path[6])
    )
  if (path.length === 5)
    return (path[3] === 'columns' ? 'Column · ' : 'Row · ') + path[4]
  return 'Zone · ' + path[2]
}

export function selectionIdentity(selection: List<Path>, selected?: Key) {
  const path = selection.last()
  if (!path) return
  if (selection.size > 1) return selection.size + ' items selected'
  if (path[0] === 'keyboard') return 'Keyboard'
  if (path.length === 1) return workspaces[path[0] as Workspace]
  if (path[0] === 'points') return pointLabel(path, selected)
  const name = workspaces[path[0] as Workspace]
  return [
    name,
    ...path
      .slice(1)
      .map((part) => (typeof part === 'number' ? '#' + (part + 1) : part)),
  ].join(' · ')
}
