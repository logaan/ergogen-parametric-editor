import type { Tool } from '../controllers/tools'
import { bounds, marqueeDrag } from '../models/marquee'

export function Marquee({ tool }: { tool: Tool }) {
  const drag = marqueeDrag(tool.marquee)
  if (!drag) return null
  const box = bounds(drag.start, drag.end)
  const color = drag.mode === 'remove' ? '#b63b30' : '#e95222'
  return (
    <rect
      className="canvas-marquee"
      x={box.left}
      y={-box.bottom}
      width={box.right - box.left}
      height={box.bottom - box.top}
      fill={color}
      fillOpacity={0.11}
      stroke={color}
      strokeWidth={1.3}
      strokeDasharray="4 2"
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
      aria-hidden="true"
    />
  )
}
