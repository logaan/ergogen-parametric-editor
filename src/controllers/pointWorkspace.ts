import { layerFocus, pointKeyPaths, selectionLevel } from '../models/hierarchy'
import type { List } from 'immutable'
import { pointGroup } from '../models/points'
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

function selectionFocus(tool: Editor['tool']) {
  if (tool.selection.isEmpty() && samePath(tool.focus, tool.path))
    return tool.focus
  return layerFocus(tool.path)
}

function sameLevel(path: Path, focus: Path) {
  return path.length > 1 && geometric(path) && samePath(layerFocus(path), focus)
}

export function pointWorkspace(state: Editor) {
  const { tool, current } = state
  const { path, selection } = tool
  if (!geometric(path)) return state
  const focus = selectionFocus(tool)
  if (!selection.every((item) => sameLevel(item, focus))) return state
  const members = pointKeyPaths(current.board, path, selection)
  const last = members.last()
  if (!last && path.length > 1) return state
  return state.merge({
    tool: tool.merge({ path: [], focus, selection: members }),
    selected: last ? String(last[1]) : '',
    scope: last ? selectionLevel(focus, path) : 'config',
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
