import { referenceValue } from '../models/references'
import { List, OrderedMap } from 'immutable'
import type { ChangeEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { affectedAxes, withAffectedAxes, anchorParts, anchorShift, anchorStep, swapPart, withAnchorKind, type AnchorKind } from '../models/anchors'
import type { Config } from '../models/design'
import { samePath } from '../models/shapes'
import type { Path } from '../models/tree'
import type { ToolProps } from './tools'

type Click = MouseEvent<HTMLButtonElement>
type Input = ChangeEvent<HTMLInputElement | HTMLSelectElement>

export function fieldPath(event: Click | Input) {
  return JSON.parse(event.currentTarget.dataset.path!) as Path
}

export function anchorHandlers(
  { board, tool, setTool }: ToolProps,
  config: Config,
  edit: (path: Path, value: unknown) => void,
  update: (next: Config) => void,
  preparePick?: () => void,
) {
  const names = board.keys.map((key) => key.name)
  function axis(event: Input) {
    const path = fieldPath(event)
    const position = Number(event.currentTarget.dataset.axis)
    const step = anchorStep(config.getIn(path))
    const effective = anchorStep(referenceValue(config, path, board.resolved))
    const shift = anchorShift(effective.get('shift'))
    edit(path, step.set('shift', shift.set(position, expression(event.currentTarget.value, 0))))
  }
  function pose(event: Input) {
    const path = fieldPath(event)
    const key = event.currentTarget.dataset.key!
    const input = event.currentTarget
    const step = anchorStep(config.getIn(path))
    const value = input.type === 'checkbox' ? (input as HTMLInputElement).checked : expression(input.value)
    edit(path, value === undefined ? step.delete(key) : step.set(key, value))
  }
  function reference(event: Input) {
    const path = fieldPath(event)
    const step = anchorStep(config.getIn(path))
    const name = event.currentTarget.value
    edit(path, name ? step.set('ref', name) : step.delete('ref'))
  }
  function setReference(path: Path, name: string) {
    if (!board.keys.some((key) => key.name === name)) return
    const step = anchorStep(config.getIn(path))
    edit(path, step.set('ref', name))
  }
  function onPoint(event: MouseEvent<SVGCircleElement> | KeyboardEvent<SVGCircleElement>) {
    if (!tool.anchorPick) return
    event.preventDefault()
    event.stopPropagation()
    const name = event.currentTarget.dataset.anchorPoint
    if (name) setReference(tool.anchorPick, name)
  }
  return {
    names,
    onKind(event: Input) {
      const path = fieldPath(event)
      const kind = event.currentTarget.value as AnchorKind
      edit(path, withAnchorKind(config.getIn(path), kind, names))
    },
    onAppend(event: Click) {
      const path = fieldPath(event)
      const parts = anchorParts(config.getIn(path))
      edit(path, parts.push(OrderedMap()))
    },
    onReorder(event: Click) {
      const path = fieldPath(event)
      const listPath = path.slice(0, -1)
      const parts = anchorParts(config.getIn(listPath))
      edit(listPath, swapPart(parts, Number(path.at(-1)), Number(event.currentTarget.dataset.step)))
    },
    onRemove(event: Click) {
      update(config.deleteIn(fieldPath(event)))
    },
    onReference: reference,
    onReferenceType(event: Click) {
      const path = fieldPath(event)
      const step = anchorStep(config.getIn(path))
      const ref = step.get('ref')
      edit(path, typeof ref === 'object' ? step.delete('ref') : step.set('ref', anchorStep(ref)))
    },
    onAngleType(event: Click) {
      const path = fieldPath(event)
      const key = event.currentTarget.dataset.key!
      const step = anchorStep(config.getIn(path))
      const value = step.get(key)
      edit(path, typeof value === 'object' ? step.delete(key) : step.set(key, anchorStep(names.first())))
    },
    onPose: pose,
    onShift: axis,
    onAffect(event: Input) {
      const path = fieldPath(event)
      const step = anchorStep(config.getIn(path))
      const current = affectedAxes(referenceValue(config, path, board.resolved))
      const input = event.currentTarget
      const axes = input instanceof HTMLInputElement
        ? input.checked ? current + input.name : current.replaceAll(input.name, '')
        : input.value
      edit(path, withAffectedAxes(step, axes))
    },
    onPick(event: Click) {
      const path = fieldPath(event)
      if (tool.anchorPick && samePath(path, tool.anchorPick)) {
        setTool(tool.set('anchorPick', null))
        return
      }
      preparePick?.()
      setTool(tool.set('anchorPick', path))
    },
    stopPointDown(event: PointerEvent<SVGCircleElement>) {
      event.stopPropagation()
    },
    onPoint,
    onPointKey(event: KeyboardEvent<SVGCircleElement>) {
      if (event.key === 'Enter' || event.key === ' ') onPoint(event)
    },
  }
}

function expression(value: string, fallback?: number) {
  if (value.trim() === '') return fallback
  return /^[-+]?\d*\.?\d+$/.test(value) ? Number(value) : value
}

export type AnchorHandlers = ReturnType<typeof anchorHandlers>
