import type { ChangeEvent } from 'react'
import {
  addPathPoint,
  canFinishPath,
  pathDraft,
  pathDraftStatus,
  pathPens,
  undoPathPoint,
  type PathPen,
} from '../models/outlinePath'
import {
  extendPath,
  insertPathPoint,
  pathParts,
  removePathPoint,
  removePathSegment,
  selectedPath,
} from '../models/pathEditing'
import { appendPart } from '../models/objects'
import { place } from '../models/shapes'
import { unique } from '../models/tree'
import type { Vector } from '../models/transform'
import type { ToolProps } from './tools'

export function outlineLocation(props: ToolProps) {
  const name =
    props.path[0] === 'outlines' && typeof props.path[1] === 'string'
      ? props.path[1]
      : unique(props.config.get('outlines'), 'outline')
  return ['outlines', name]
}

export function pathHandlers(props: ToolProps) {
  const { config, tool, setTool, commit } = props
  const draft = tool.pathDraft
  const selected = selectedPath(
    props.board.shapes.outlines,
    props.path,
    tool.instance,
  )
  const fail = (error: unknown) =>
    setTool(
      tool.set('error', error instanceof Error ? error.message : String(error)),
    )
  function update(next: NonNullable<typeof draft>) {
    setTool(tool.merge({ pathDraft: next, error: '' }))
  }
  function start(target: ToolProps['path'], next: NonNullable<typeof draft>) {
    setTool(
      tool.merge({
        path: target,
        pathDraft: next,
        action: 'draw-path',
        drag: undefined,
        error: '',
      }),
    )
  }
  function edit(change: typeof insertPathPoint) {
    if (!selected || tool.pathPoint === undefined) return
    try {
      const { part, instance } = selected
      const updated = change(config, part, instance, tool.pathPoint)
      if (updated !== config) commit(updated, part.path)
    } catch (error) {
      fail(error)
    }
  }
  function extend() {
    if (!selected) return
    const { part, instance } = selected
    const end = instance.vertices.at(-1)
    if (!end) return
    start(
      part.path,
      pathDraft({
        start: place(end, instance.pose, part.scale),
        extending: true,
      }),
    )
  }

  const pointEdits = new Map([
    ['insert', insertPathPoint],
    ['remove-point', removePathPoint],
    ['remove-segment', removePathSegment],
  ])

  return {
    onDrawPath() {
      start(outlineLocation(props), pathDraft())
    },
    onPathEdit(event: ChangeEvent<HTMLSelectElement>) {
      const action = event.currentTarget.value
      if (action === 'extend') return extend()
      const change = pointEdits.get(action)
      if (change) edit(change)
    },
    onPathPen(event: ChangeEvent<HTMLSelectElement>) {
      const pen = event.currentTarget.value as PathPen
      if (!draft || !Object.hasOwn(pathPens, pen)) return
      if (draft.pending.size) {
        fail(
          'Finish the current segment or undo its points before changing the segment type.',
        )
        return
      }
      update(draft.set('pen', pen))
    },
    addDraftPoint(position: Vector) {
      if (!draft) return
      try {
        update(addPathPoint(draft, position))
      } catch (error) {
        fail(error)
      }
    },
    undoDraftPoint() {
      if (draft) update(undoPathPoint(draft))
    },
    finishPath() {
      if (!draft) return
      if (!canFinishPath(draft)) {
        fail(pathDraftStatus(draft))
        return
      }
      try {
        if (draft.extending && selected) {
          const { part, instance } = selected
          commit(extendPath(config, part, instance, draft), part.path)
          return
        }
        const result = appendPart(config, outlineLocation(props), {
          what: 'path',
          segments: pathParts(draft),
        })
        commit(result.config, result.path)
      } catch (error) {
        fail(error)
      }
    },
  }
}
