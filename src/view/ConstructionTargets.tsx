import { ReferenceLines, type ReferenceControls } from './ReferenceLines'
import { List, type Set } from 'immutable'
import type { Board, Config } from '../models/design'
import {
  constructionTargets,
  lineHeight,
  targetWidth,
} from '../models/constructionTargets'
import type { Placement } from '../models/arrangement'
import type { Frame } from '../models/transform'
import type { Path } from '../models/tree'
import './constructionTargets.css'

type Props = Readonly<{
  references?: ReferenceControls
  showGroups?: boolean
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

function pointLabel(path: Path, label: string) {
  return path.length === 7 ? [path[2], path[4], label].join(' / ') : label
}

export function ConstructionTargets({
  workspace,
  references,
  showGroups,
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
  const targets = constructionTargets(board, config, hidden, focus, workspace, placement, references?.steps, showGroups)
  return (
    <>
      {references && <ReferenceLines {...references} targets={targets} />}
      {targets.filter(target => !target.reference).map(({ kind, path, label, lines, height, x, y, end, side }) => {
        const id = JSON.stringify(path)
        const canEnter = kind === 'zone' || kind === 'column'
        const qualified = kind === 'point' ? pointLabel(path, label) : label
        const name = `Select ${kind} ${qualified}`
        const entry = canEnter
          ? ` · Enter again or double-click to enter ${kind}`
          : ''
        const start = {
          left: `${targetWidth / 2} 0`,
          right: `${-targetWidth / 2} 0`,
          top: `0 ${height / 2}`,
          bottom: `0 ${-height / 2}`,
        }[side]
        return (
          <g
            key={id}
            className="construction-target"
            data-construction-target={kind}
            data-construction-side={side}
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
              x={-targetWidth / 2}
              y={-height / 2}
              width={targetWidth}
              height={height}
              rx={1.3}
            />
            <text
              className="construction-target-label"
              textAnchor="middle"
              dominantBaseline="central"
            >
              {lines.map((line, index) => (
                <tspan
                  key={index}
                  x={0}
                  y={(index - (lines.size - 1) / 2) * lineHeight}
                >
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        )
      })}
    </>
  )
}
