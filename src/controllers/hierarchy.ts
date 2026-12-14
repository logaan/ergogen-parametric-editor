import { selectionMode, selectionPointer, transformHandles } from './selectionInput'
import { List, Set } from 'immutable'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { editableKeys, keyPath, type Key } from '../models/design'
import {
  ascend,
  clicked,
  depth,
  groupSelection,
  inside,
  projectSelection,
} from '../models/hierarchy'
import { samePath } from '../models/shapes'
import { layerSelection, treeChoice } from '../models/layerTree'
import { reviseSelection } from '../models/marquee'
import { marqueeHandlers, type MarqueeSelect } from './marquee'
import type { KeyIntent, Viewport } from './canvas'
import type { editorHandlers } from './editor'
import type { Path } from './tools'

function keyAt(target: Element, keys: List<Key>) {
  const name = target.closest<SVGElement>('[data-key]')?.dataset.key
  return keys.find((key) => key.name === name)
}

function targetPath(target: SVGGElement): Path {
  return JSON.parse(target.dataset.path!)
}

function entersLevel(target: SVGGElement) {
  const kind = target.dataset.constructionTarget
  return kind === 'zone' || kind === 'column'
}

export function hierarchyHandlers(
  editor: ReturnType<typeof editorHandlers>,
  viewport: Viewport,
  hidden = Set<string>(),
  leaveBoard?: () => void,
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
    if (leaveBoard) return leaveBoard()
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
  const capture = marqueeHandlers(tools, viewport, marquee, hidden)
  function partAt(target: Element) {
    const data =
      target.closest<SVGElement>('[data-layer-path]')?.dataset.layerPath
    return data ? (JSON.parse(data) as Path) : undefined
  }

  function selectLayer(
    event: PointerEvent<SVGElement> | KeyboardEvent<SVGGElement>,
    next: Path,
    layers = layerSelection(board, selection, focus),
  ) {
    event.stopPropagation()
    const mode = selectionMode(event)
    const chosen = treeChoice(layers, next, mode)
    if (chosen.isEmpty() && focus.length) return selectMany(chosen, focus)
    editor.selectLayers(chosen)
  }

  function onTargetSelect(event: PointerEvent<SVGGElement>) {
    if (event.button !== 0) return
    selectLayer(event, targetPath(event.currentTarget))
  }

  function canEnter(event: KeyboardEvent<SVGGElement>, layers: List<Path>, next: Path) {
    return selectionMode(event) === 'replace' && entersLevel(event.currentTarget) &&
      layers.size === 1 && samePath(layers.first()!, next)
  }

  function onTargetKeyDown(event: KeyboardEvent<SVGGElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    if (event.repeat) return event.stopPropagation()
    const next = targetPath(event.currentTarget)
    const layers = layerSelection(board, selection, focus)
    if (event.key === 'Enter' && canEnter(event, layers, next)) {
      event.stopPropagation()
      selectMany(List(), next)
      return
    }
    selectLayer(event, next, layers)
  }

  function onTargetDoubleClick(event: MouseEvent<SVGGElement>) {
    event.stopPropagation()
    if (event.button !== 0 || selectionMode(event) !== 'replace') return
    if (entersLevel(event.currentTarget))
      selectMany(List(), targetPath(event.currentTarget))
  }

  function groupClick(event: PointerEvent<SVGSVGElement>, part: Path) {
    if (points && focus.length) return capture.onPointerDownCapture(event, true)
    const group = part.slice(0, 2)
    const entered = path.length > 2 && samePath(path.slice(0, 2), group)
    if (!entered) return selectLayer(event, group)
    if (selectionMode(event) !== 'replace') selectLayer(event, part)
  }
  function outside(event: PointerEvent<SVGSVGElement>, target: Element) {
    const key = target.closest('[data-group-handles]')
      ? document
          .elementsFromPoint(event.clientX, event.clientY)
          .map((element) => keyAt(element, editable))
          .find(Boolean)
      : keyAt(target, editable)
    return key && !inside(key, focus)
  }
  function onPointerDownCapture(event: PointerEvent<SVGSVGElement>) {
    if (!selectionPointer(event, viewport) || tool.action) return
    const target = event.target as Element
    if (target.closest('[data-construction-target]')) return
    if (path[0] === 'keyboard' && !target.closest('[data-key],[data-layer-path]')) {
      event.stopPropagation()
      return tools.choose(['points'])
    }
    if (outside(event, target)) return capture.onPointerDownCapture(event, true)
    selectTarget(event, target)
  }
  function selectTarget(event: PointerEvent<SVGSVGElement>, target: Element) {
    if (target.closest(transformHandles)) return
    const part = partAt(target)
    if (part) return groupClick(event, part)
    if (!points && target.closest('[data-key]'))
      return crossLayerKey(event, target)
    capture.onPointerDownCapture(event)
  }
  function crossLayerKey(event: PointerEvent<SVGSVGElement>, target: Element) {
    const key = keyAt(target, editable)
    if (key && selectionMode(event) !== 'replace')
      selectLayer(event, keyPath(key).slice(0, 3))
  }
  function select(key?: Key, intent: KeyIntent = 'select') {
    if (!key || !inside(key, focus)) return reset()
    if (!points) return editor.selectLayers(List([keyPath(key).slice(0, 3)]))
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
      selectionMode(event) !== 'replace'
    )
      return
    const part = partAt(event.target as Element)
    if (part && samePath(part.slice(0, 2), path.slice(0, 2))) tools.choose(part)
  }
  function level(event: MouseEvent<HTMLButtonElement>) {
    const next = JSON.parse(event.currentTarget.dataset.level!) as Path
    selectMany(List(), next)
  }
  return {
    up,
    onTargetSelect,
    onTargetKeyDown,
    onTargetDoubleClick,
    select,
    level,
    capture: { ...capture, onDoubleClick, onPointerDownCapture },
  }
}
