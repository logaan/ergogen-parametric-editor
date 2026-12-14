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
import { marqueeHandlers, type MarqueeSelect } from './marquee'
import type { Viewport } from './canvas'
import type { editorHandlers } from './editor'
import type { Path } from './tools'

function hit(event: MouseEvent, keys: List<Key>) {
  const target = (event.target as Element).closest<SVGElement>(
    '[data-key],[data-handle-key]',
  )
  const nearest =
    target ??
    document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((el) => el.closest('[data-key]'))
      .find(Boolean)
  const name =
    nearest?.getAttribute('data-key') ??
    nearest?.getAttribute('data-handle-key')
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
  const marquee: MarqueeSelect = (paths, mode, hits) => {
    if (!mode || !hits) return up()
    if (!points) return selectMany(paths)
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
    if (data.pcbEdge) return [...path.slice(0, 2), 'outlines', data.pcbEdge]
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
  function onPointerDownCapture(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || viewport.mode === 'pan' || tool.action) return
    const target = event.target as Element
    if (target.closest('[data-points-handle],[data-handle-key]')) return
    const key = points && hit(event, editable)
    if (key && !inside(key, focus)) {
      event.stopPropagation()
      if (!event.shiftKey && !event.altKey) up()
      return
    }
    if (groupClick(event)) return
    capture.onPointerDownCapture(event)
  }
  function select(key?: Key) {
    if (!key) return up()
    const group = keys
      ? groupSelection(board, key, focus)
      : List([keyPath(key).slice(0, depth(focus))])
    selectMany(clicked(selection, group), focus)
  }
  function enter(key: Key) {
    const next = keyPath(key).slice(0, depth(focus))
    if (next.length >= 7) return
    const children = keys
      ? groupSelection(board, key, next)
      : List([keyPath(key).slice(0, depth(next))])
    selectMany(children, next)
  }
  function onDoubleClick(event: MouseEvent<SVGSVGElement>) {
    if (viewport.mode === 'pan' || tool.action) return
    if (!points) {
      const part = document
        .elementsFromPoint(event.clientX, event.clientY)
        .map(partAt)
        .find(Boolean)
      if (part) tools.choose(part)
      return
    }
    const key = hit(event, editable)
    if (key && inside(key, focus)) enter(key)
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
