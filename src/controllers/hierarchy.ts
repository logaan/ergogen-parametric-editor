import { List } from 'immutable'
import type { MouseEvent, PointerEvent } from 'react'
import { editableKeys, keyPath, type Key } from '../models/design'
import {
  ascend,
  clicked,
  depth,
  groupSelection,
  inside,
  projectSelection,
} from '../models/hierarchy'
import { groupPath } from '../models/pcb'
import { reviseSelection } from '../models/marquee'
import { marqueeHandlers, type MarqueeSelect } from './marquee'
import type { KeyIntent, Viewport } from './canvas'
import type { editorHandlers } from './editor'
import type { Path } from './tools'

function keyAt(target: Element, keys: List<Key>) {
  const name = target.closest<SVGElement>('[data-key]')?.dataset.key
  return keys.find((key) => key.name === name)
}

export function hierarchyHandlers(
  editor: ReturnType<typeof editorHandlers>,
  viewport: Viewport,
) {
  const { tools, selectMany } = editor
  const { board, tool, path } = tools
  const { focus, selection } = tool
  const editable = editableKeys(board.keys)
  const keys = !path.length
  const points = keys || path[0] === 'points'
  const parent = points ? ascend(focus) : path.slice(0, 1)
  function up() {
    if (!points) return tools.choose(path.slice(0, 2))
    selectMany(List(), parent)
  }
  function reset() {
    if (!points) return editor.selectLayers(List())
    selectMany(List(), [])
  }
  const marquee: MarqueeSelect = (_paths, mode, hits) => {
    if (!mode || !hits) return reset()
    if (!points) {
      const base = path.slice(0, 2)
      const valid = hits.filter((hit) =>
        base.every((part, index) => hit[index] === part),
      )
      const targets =
        base.length === 1 ? valid.map((part) => part.slice(0, 2)) : valid
      return selectMany(reviseSelection(selection, targets, mode))
    }
    const targets = projectSelection(board, keys, focus, selection, hits, mode)
    selectMany(targets, focus)
  }
  const capture = marqueeHandlers(tools, viewport, marquee)
  function partAt(target: Element) {
    const data = target.closest<SVGElement>(
      '[data-shape-index],[data-footprint-group],[data-pcb-edge]',
    )?.dataset
    if (!data) return
    if (data.footprintGroup)
      return groupPath(tools.config, String(path[1]), data.footprintGroup)
    if (data.pcbEdge !== undefined) {
      const parent = [...path.slice(0, 2), 'outlines']
      return [
        ...parent,
        List.isList(tools.config.getIn(parent))
          ? Number(data.pcbEdge)
          : data.pcbEdge,
      ]
    }
    const parts =
      path[0] === 'cases' ? board.shapes.cases : board.shapes.outlines
    return parts[Number(data.shapeIndex)]?.path
  }
  function groupClick(event: PointerEvent<SVGSVGElement>) {
    if (points || path.length > 2 || event.shiftKey || event.altKey)
      return false
    const part = partAt(event.target as Element)
    if (!part) return false
    event.stopPropagation()
    tools.choose(part.slice(0, 2))
    return true
  }
  function outside(event: PointerEvent<SVGSVGElement>, target: Element) {
    if (!points) {
      const part = partAt(target)
      return part && path.length >= 2 && part[1] !== path[1]
    }
    const key = target.closest('[data-group-handles]')
      ? document
          .elementsFromPoint(event.clientX, event.clientY)
          .map((element) => keyAt(element, editable))
          .find(Boolean)
      : keyAt(target, editable)
    return key && !inside(key, focus)
  }
  function onPointerDownCapture(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || viewport.mode === 'pan' || tool.action) return
    const target = event.target as Element
    if (outside(event, target)) return capture.onPointerDownCapture(event, true)
    if (points && target.closest('[data-points-handle],[data-handle-key]'))
      return
    if (groupClick(event)) return
    capture.onPointerDownCapture(event)
  }
  function select(key?: Key, intent: KeyIntent = 'select') {
    if (!key || !inside(key, focus)) return reset()
    if (intent === 'enter') return enter(key)
    const group = keys
      ? groupSelection(board, key, focus)
      : List([keyPath(key).slice(0, depth(focus))])
    selectMany(clicked(selection, group), focus)
  }
  function enter(key: Key) {
    const next = keyPath(key).slice(0, depth(focus))
    if (next.length >= 7) return
    selectMany(List(), next)
  }
  function onDoubleClick(event: MouseEvent<SVGSVGElement>) {
    if (
      points ||
      viewport.mode === 'pan' ||
      tool.action ||
      event.shiftKey ||
      event.altKey
    )
      return
    const part = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map(partAt)
      .find(Boolean)
    if (part && (path.length === 1 || part[1] === path[1])) tools.choose(part)
  }
  function level(event: MouseEvent<HTMLButtonElement>) {
    const next = JSON.parse(event.currentTarget.dataset.level!) as Path
    selectMany(List(), next)
  }
  return {
    up,
    select,
    level,
    capture: { ...capture, onDoubleClick, onPointerDownCapture },
  }
}
