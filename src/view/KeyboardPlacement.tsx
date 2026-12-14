import type { placementHandlers } from '../controllers/arrangement'
import type { Placement } from '../models/arrangement'
import './keyboardPlacement.css'

type Props = Readonly<{
  placement: Placement
  handlers: ReturnType<typeof placementHandlers>
}>

export function KeyboardOverlay({ placement, handlers }: Props) {
  const { frame, center, angle } = placement
  const padding = 3
  const width = frame.width + padding * 2
  const height = frame.height + padding * 2
  const top = -height / 2
  return (
    <g className="keyboard-placement" {...handlers.pointer}
      transform={`translate(${center.x},${-center.y}) rotate(${-angle})`}>
      <rect className="keyboard-placement-box" data-keyboard-handle="move" x={-width / 2} y={top}
        width={width} height={height} rx={2}>
        <title>Move keyboard (arrow keys, Shift for larger steps)</title>
      </rect>
      <path className="keyboard-placement-stem" d={`M 0 ${top} v -7`} />
      <g className="keyboard-placement-turn" data-keyboard-handle="rotate">
        <title>Rotate keyboard ([ or ]) · Shift+drag to snap to 15°</title>
        <circle className="keyboard-placement-turn-target" cy={top - 7} r={4} />
        <circle className="keyboard-placement-grip" cy={top - 7} r={1.4} />
      </g>
    </g>
  )
}

function PlacementField({ label, name, value, units, handlers }: Readonly<{
  label: string
  name: string
  value: number
  units: string
  handlers: Props['handlers']
}>) {
  return (
    <label className="keyboard-placement-field">
      {label}
      <span>
        <input key={value} type="number" name={name} step="any" defaultValue={value}
          aria-label={`${label} (${units})`} title={`Set ${label.toLowerCase()} in ${units} (Enter to apply, Escape to cancel)`}
          onBlur={handlers.onBlur} onKeyDown={handlers.onKeyDown} />
        <span aria-hidden="true">{units}</span>
      </span>
    </label>
  )
}

export function KeyboardGeometry({ placement, handlers }: Props) {
  return (
    <div className="keyboard-placement-geometry">
      <p>Placement is for comparison and does not change the Ergogen configuration.</p>
      <div className="keyboard-placement-fields">
        <PlacementField label="Center X" name="x" value={placement.center.x} units="mm" handlers={handlers} />
        <PlacementField label="Center Y" name="y" value={placement.center.y} units="mm" handlers={handlers} />
        <PlacementField label="Rotation" name="angle" value={placement.angle} units="°" handlers={handlers} />
      </div>
      <button type="button" title="Reset keyboard placement" onClick={handlers.reset}>Reset placement</button>
    </div>
  )
}
