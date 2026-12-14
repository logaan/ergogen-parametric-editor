import type { List } from 'immutable'
import { pointGroup, pointSelectionKeys } from '../models/points'
import { samePath } from '../models/shapes'
import type { Path } from '../models/tree'
import type { Editor } from './editor'
import type { ToolProps } from './tools'

function geometric(path: Path) {
  const group = pointGroup(path)
  return (
    path[0] === 'points' && group.scope !== 'row' && samePath(group.path, path)
  )
}

function parent(path: Path): Path {
  if (path.length === 7) return path.slice(0, 5)
  return path.length === 5 ? path.slice(0, 3) : []
}

function selectionFocus(tool: Editor['tool']) {
  if (tool.selection.isEmpty() && samePath(tool.focus, tool.path))
    return tool.focus
  return parent(tool.path)
}

export function pointWorkspace(state: Editor) {
  const { tool, current } = state
  const { path, selection } = tool
  if (!geometric(path) || !selection.every((item) => item.length > 1 && geometric(item))) return state
  const focus = selectionFocus(tool)
  if (!selection.every((item) => samePath(parent(item), focus))) return state
  const keys = selection.size
    ? pointSelectionKeys(current.board, path, selection)
    : current.board.keys.clear()
  if (!keys.size && path.length > 1) return state
  const members = keys.map<Path>((key) => ['keys', key.name])
  const scope =
    path.length === 7 ? 'key' : path.length === 5 ? 'column' : 'zone'
  return state.merge({
    tool: tool.merge({ path: [], focus, selection: members }),
    selected: keys.last()?.name ?? '',
    scope: keys.size ? scope : 'config',
  })
}

export function pointTools(props: ToolProps, layers: List<Path>): ToolProps {
  if (props.path.length) return props
  const { tool } = props
  const path = layers.last() ?? (tool.focus.length ? tool.focus : ['points'])
  return {
    ...props,
    path,
    tool: tool.set('selection', layers),
    setTool: (next) => props.setTool(next.set('selection', tool.selection)),
  }
}
