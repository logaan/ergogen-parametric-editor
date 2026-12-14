import { List, type Set } from 'immutable'
import type { Board, Config } from '../models/design'
import {
  constructionTargets,
  rowTargetHeight,
  rowTargetWidth,
} from '../models/rowTargets'
import type { Placement } from '../models/arrangement'
import type { Frame } from '../models/transform'
import type { Path } from '../models/tree'
import './constructionTargets.css'

type Props = Readonly<{
  workspace: Frame
  placement?: Placement
  board: Board
  config: Config
  hidden: Set<string>
  focus: Path
  selection: List<Path>
  onSelect: React.PointerEventHandler<SVGGElement>
  onTargetKeyDown: React.KeyboardEventHandler<SVGGElement>
  onTargetDoubleClick: React.MouseEventHandler<SVGGElement>
}>

function shortLabel(label: string) {
  const characters = Array.from(label)
  return characters.length > 7
    ? `${characters.slice(0, 4).join('')}…${characters.slice(-2).join('')}`
    : label
}

function pointLabel(path: Path, label: string) {
  return path.length === 7 ? [path[2], path[4], label].join(' / ') : label
}

export function ConstructionTargets({
  workspace,
  placement,
  board,
  config,
  hidden,
  focus,
  selection,
  onSelect,
  onTargetKeyDown,
  onTargetDoubleClick,
}: Props) {
  const selected = selection.map((path) => JSON.stringify(path)).toSet()
  return (
    <>
      {constructionTargets(
        board,
        config,
        hidden,
        focus,
        workspace,
        placement,
      ).map(({ kind, path, label, x, y, end }) => {
        const id = JSON.stringify(path)
        const canEnter = kind === 'zone' || kind === 'column'
        const qualified = kind === 'point' ? pointLabel(path, label) : label
        const name = `Select ${kind} ${qualified}`
        const entry = canEnter
          ? ` · Enter again or double-click to enter ${kind}`
          : ''
        const start =
          kind === 'column'
            ? `0 ${rowTargetHeight / 2}`
            : `${rowTargetWidth / 2} 0`
        return (
          <g
            key={id}
            className="construction-target"
            data-construction-target={kind}
            data-row-target={kind === 'row' ? 'true' : undefined}
            data-path={id}
            transform={`translate(${x},${-y})`}
            tabIndex={0}
            role="button"
            aria-label={name}
            aria-pressed={selected.has(id)}
            onPointerDown={onSelect}
            onKeyDown={onTargetKeyDown}
            onDoubleClick={canEnter ? onTargetDoubleClick : undefined}
          >
            <title>{`${name} (Enter or Space) · Shift to add · Alt to remove${entry}`}</title>
            <path
              className="construction-target-leader"
              d={`M${start}L${end.x - x} ${y - end.y}`}
            />
            <circle
              className="construction-target-end"
              cx={end.x - x}
              cy={y - end.y}
              r={0.62}
            />
            <rect
              className="construction-target-box"
              x={-rowTargetWidth / 2}
              y={-rowTargetHeight / 2}
              width={rowTargetWidth}
              height={rowTargetHeight}
              rx={1.3}
            />
            <text
              className="construction-target-label"
              textAnchor="middle"
              dominantBaseline="central"
            >
              {shortLabel(label)}
            </text>
          </g>
        )
      })}
    </>
  )
}
