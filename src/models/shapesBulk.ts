import type { List } from 'immutable'
import type { Config } from './design'
import {
  add,
  around,
  editOutline,
  multiply,
  radiusRatio,
  rotate,
  samePath,
  type CasePart,
  type OutlineInstance,
  type OutlinePart,
  type ShapeDrag,
  type ShapeGeometry,
} from './shapes'
import { caseGuides, changeCase, editCase } from './shapesCase'
import type { Path } from './tree'
import type { Vector } from './transform'

function centerOf(drag: ShapeDrag) {
  return drag.kind === 'outline'
    ? multiply(drag.geometry.pose, drag.part.scale)
    : caseGuides(drag.part).center
}

function shiftedGesture(drag: ShapeDrag, center: Vector, end: Vector) {
  if (drag.handle === 'move') return { start: drag.start, end }
  const start = add(center, { x: 1, y: 0 })
  if (drag.handle === 'rotate') {
    const angle = around(centerOf(drag), drag.start, end)
    return { start, end: add(center, rotate({ x: 1, y: 0 }, angle)) }
  }
  if (drag.handle === 'scale') {
    const factor = radiusRatio(centerOf(drag), drag.start, end)
    return { start, end: add(center, { x: factor, y: 0 }) }
  }
}

export function outlineGesture(
  drag: ShapeDrag,
  part: OutlinePart,
  geometry: OutlineInstance,
  instance: number,
  end = drag.end,
) {
  if (samePath(drag.part.path, part.path) && instance === drag.instance)
    return { start: drag.start, end }
  return shiftedGesture(drag, multiply(geometry.pose, part.scale), end)
}

export function caseGesture(drag: ShapeDrag, part: CasePart, end = drag.end) {
  if (samePath(drag.part.path, part.path)) return { start: drag.start, end }
  if (
    drag.handle === 'height' &&
    drag.kind === 'case' &&
    part.kind === 'outline'
  ) {
    const source = changeCase(drag.part, drag.handle, drag.start, end)
    const target = caseGuides(part)
    return {
      start: target.top,
      end: add(
        target.top,
        multiply(target.unit, source.extrude - drag.part.extrude),
      ),
    }
  }
  if (drag.handle === 'move' || drag.handle === 'rotate')
    return shiftedGesture(drag, caseGuides(part).center, end)
}

export function editSelectedShapes(
  config: Config,
  geometry: ShapeGeometry,
  selection: List<Path>,
  drag: ShapeDrag,
  end: Vector,
) {
  const primary =
    drag.kind === 'outline'
      ? editOutline(
          config,
          drag.part,
          drag.geometry,
          drag.handle,
          drag.vertex,
          drag.start,
          end,
        )
      : editCase(config, drag.part, drag.handle, drag.start, end)
  if (
    drag.handle === 'vertex' ||
    !selection.some((path) => samePath(path, drag.part.path))
  )
    return primary
  const companions = selection.filterNot((path) =>
    samePath(path, drag.part.path),
  )
  return companions.reduce((next, path) => {
    const outline = geometry.outlines.find((part) => samePath(part.path, path))
    const instance = outline?.instances[0]
    if (outline && instance) {
      const gesture = outlineGesture(drag, outline, instance, 0, end)
      return gesture
        ? editOutline(
            next,
            outline,
            instance,
            drag.handle,
            0,
            gesture.start,
            gesture.end,
          )
        : next
    }
    const part = geometry.cases.find((part) => samePath(part.path, path))
    const gesture = part && caseGesture(drag, part, end)
    return part && gesture
      ? editCase(next, part, drag.handle, gesture.start, gesture.end)
      : next
  }, primary)
}
