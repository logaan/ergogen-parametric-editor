import type { Set } from 'immutable'
import type { AnchorHandlers } from '../controllers/anchorFields'
import type { Tool } from '../controllers/tools'
import type { Board } from '../models/design'
import type { MatchPreview } from '../models/placement'
import { keyHidden } from '../models/visibility'
import './placement.css'

type Props = {
  board: Board
  tool: Tool
  hidden: Set<string>
  editing: boolean
  comparing: boolean
  preview?: MatchPreview
  handlers: AnchorHandlers
}

export function PlacementOverlay({ board, tool, hidden, preview, handlers, editing, comparing }: Props) {
  if (!editing || comparing) return null
  if (tool.anchorPick)
    return (
      <g className="anchor-targets" role="group" aria-label="Choose an anchor point">
        {board.keys.filter((key) => !keyHidden(hidden, key, board)).map((key) => (
          <circle
            key={key.name}
            cx={key.x}
            cy={-key.y}
            r={2.6}
            tabIndex={0}
            role="button"
            aria-label={'Use point ' + key.name}
            data-anchor-point={key.name}
            onPointerDown={handlers.stopPointDown}
            onClick={handlers.onPoint}
            onKeyDown={handlers.onPointKey}
          >
            <title>{'Use point ' + key.name + ' (Enter or Space)'}</title>
          </circle>
        ))}
      </g>
    )
  return (
    <g className="placement-markers" aria-hidden="true">
      {preview?.positions.map(({ x, y }, index) => (
        <circle key={index} cx={x} cy={-y} r={2.3} />
      ))}
    </g>
  )
}
