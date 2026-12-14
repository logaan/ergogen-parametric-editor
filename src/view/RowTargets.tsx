import { List, type Set } from 'immutable'
import type { Board, Config } from '../models/design'
import {
  rowTargetHeight,
  rowTargets,
  rowTargetWidth,
} from '../models/rowTargets'
import type { Placement } from '../models/arrangement'
import type { Frame } from '../models/transform'
import type { Path } from '../models/tree'
import './rowTargets.css'

type Props = Readonly<{
  workspace: Frame
  placement?: Placement
  board: Board
  config: Config
  hidden: Set<string>
  focus: Path
  selection: List<Path>
  onSelect: React.PointerEventHandler<SVGGElement>
  onRowKeyDown: React.KeyboardEventHandler<SVGGElement>
}>

function shortLabel(label: string) {
  const characters = Array.from(label)
  return characters.length > 7 ? characters.slice(0, 6).join('') + '…' : label
}

export function RowTargets({
  workspace,
  placement,
  board,
  config,
  hidden,
  focus,
  selection,
  onSelect,
  onRowKeyDown,
}: Props) {
  const selected = selection.map((path) => JSON.stringify(path)).toSet()
  return (
    <>
      {rowTargets(board, config, hidden, focus, workspace, placement).map(
        ({ path, label, x, y, end }) => {
          const id = JSON.stringify(path)
          return (
            <g
              key={id}
              className="row-target"
              data-row-target="true"
              data-path={id}
              transform={`translate(${x},${-y})`}
              tabIndex={0}
              role="button"
              aria-label={`Select row ${label}`}
              aria-pressed={selected.has(id)}
              onPointerDown={onSelect}
              onKeyDown={onRowKeyDown}
            >
              <title>{`Select row ${label} (Enter or Space) · Shift to add · Alt to remove`}</title>
              <path
                className="row-target-leader"
                d={`M${rowTargetWidth / 2} 0L${end.x - x} ${y - end.y}`}
              />
              <circle className="row-target-end" cx={end.x - x} cy={y - end.y} r={0.62} />
              <rect
                className="row-target-box"
                x={-rowTargetWidth / 2}
                y={-rowTargetHeight / 2}
                width={rowTargetWidth}
                height={rowTargetHeight}
                rx={1.3}
              />
              <text
                className="row-target-label"
                textAnchor="middle"
                dominantBaseline="central"
              >
                {shortLabel(label)}
              </text>
            </g>
          )
        },
      )}
    </>
  )
}
