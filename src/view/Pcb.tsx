import { Crosshair, Layers2, RotateCcw, RotateCw, X } from 'lucide-react'
import { canPlaceFootprint, pcbDrag, type pcbHandlers } from '../controllers/pcb'
import type { ToolProps } from '../controllers/tools'
import {
  isFootprintPath, placeFootprintAction, previewFootprint, visiblePcbLayer,
  type PcbFootprint, type PcbPad, type PcbPose,
} from '../models/pcb'
import './pcb.css'

type Props = ToolProps & { handlers: ReturnType<typeof pcbHandlers> }

function Pad({ pad }: { pad: PcbPad }) {
  return <g transform={`translate(${pad.x} ${pad.y}) rotate(${pad.r})`}
    data-pcb-back={pad.layers.includes('B.Cu') && !pad.layers.includes('F.Cu')}
    data-pcb-plated={pad.plated}>
    <rect className="pcb-pad" x={-pad.width / 2} y={-pad.height / 2}
      width={pad.width} height={pad.height} rx={pad.radius} />
    {pad.drill && <rect className="pcb-drill"
      x={pad.drill.x - pad.drill.width / 2} y={pad.drill.y - pad.drill.height / 2}
      width={pad.drill.width} height={pad.drill.height}
      rx={Math.min(pad.drill.width, pad.drill.height) / 2} />}
  </g>
}

function Footprint({ footprint, layer, selected, focused, delta }: Readonly<{
  footprint: PcbFootprint
  layer: string
  selected: boolean
  focused: boolean
  delta?: PcbPose
}>) {
  const { x, y, r } = previewFootprint(footprint, delta)
  const pads = footprint.pads.filter(pad => pad.layers.some(value => visiblePcbLayer(value, layer)))
  const shapes = footprint.shapes.filter(shape => visiblePcbLayer(shape.layer, layer))
  const texts = footprint.texts.filter(text => visiblePcbLayer(text.layer, layer))
  const hasArt = pads.length || shapes.length || texts.length
  const rotateOffset = Math.min(-9, ...pads.map(pad => pad.y - pad.height / 2 - 4))
  if (!hasArt && !selected && layer !== 'all') return null
  return <g className="pcb-footprint" data-footprint-group={footprint.group}
    data-footprint-index={footprint.index} data-selected={selected}
    transform={`translate(${x} ${-y}) rotate(${-r})`}
    role="button" tabIndex={0} aria-pressed={selected}
    aria-label={`${footprint.group} placement ${footprint.index + 1}`}>
    {shapes.map((shape, index) => <path key={index} className="pcb-print"
      d={shape.d} strokeWidth={Math.max(.12, shape.width)}
      data-filled={shape.filled} data-layer={shape.layer} />)}
    {pads.map((pad, index) => <Pad key={index} pad={pad} />)}
    {texts.map((text, index) => <text key={index} className="pcb-text"
      x={text.x} y={text.y} fontSize={text.size} data-layer={text.layer}
      transform={`rotate(${text.r} ${text.x} ${text.y})`}
      textAnchor="middle" dominantBaseline="central">{text.value}</text>)}
    <circle className="pcb-center-target" r={3} />
    {(selected || !hasArt) && <path className="pcb-origin" d="M -2.4 0 H 2.4 M 0 -2.4 V 2.4" />}
    {focused && <g className="pcb-turn" data-footprint-group={footprint.group}
      data-footprint-index={footprint.index} data-rotate-footprint="true" aria-hidden="true">
      <path d={`M 0 -2.4 V ${rotateOffset}`} />
      <circle className="pcb-turn-target" cy={rotateOffset} r={3} />
      <circle className="pcb-turn-grip" cy={rotateOffset} r={1.2} />
    </g>}
  </g>
}

export function Pcb({ board, path, tool, handlers }: Props) {
  if (path[0] !== 'pcbs' || path[1] === undefined) return null
  const name = String(path[1])
  const pcb = board.pcb.find(candidate => candidate.name === name)
  const group = isFootprintPath(path) ? String(path[3]) : undefined
  const drag = pcbDrag(tool)
  const selected = tool.selection.filter(item => item[1] === name)
  const selectedFootprints = selected.filter(isFootprintPath).map(item => String(item[3])).toSet()
  const selectedOutlines = selected.filter(item => item[2] === 'outlines').map(item => String(item[3])).toSet()
  return <g className="pcb-overlay" onPointerDown={handlers.onPointerDown} onPointerMove={handlers.onPointerMove}
    onPointerUp={handlers.onPointerUp} onPointerCancel={handlers.onPointerCancel}
    onLostPointerCapture={handlers.onPointerCancel} onKeyDown={handlers.onKeyDown}>
    <g data-tool-bounds="true">
      {pcb?.outlines.filter(outline => visiblePcbLayer(outline.layer, tool.pcbLayer)).map(outline =>
        <path key={outline.name} className="pcb-outline" data-pcb-outline="true" data-pcb-edge={outline.name}
          data-selected={selectedOutlines.has(outline.name) || path[2] === 'outlines' && String(path[3]) === outline.name}
          d={outline.d} role="button" tabIndex={0} aria-label={`${outline.name}, ${outline.layer}`} />)}
      {pcb?.footprints.map(footprint => <Footprint key={`${footprint.group}:${footprint.index}`}
        footprint={footprint} layer={tool.pcbLayer} selected={footprint.group === group || selectedFootprints.has(footprint.group)}
        focused={footprint.group === group && footprint.index === tool.instance}
        delta={drag?.preview?.get(footprint.group)} />)}
    </g>
    {tool.action === placeFootprintAction && <rect className="pcb-placement-target"
      x={-1000000} y={-1000000} width={2000000} height={2000000} />}
  </g>
}

export function PcbTools({ config, path, tool, handlers }: Props) {
  if (path[0] !== 'pcbs' || path[1] === undefined) return null
  const footprint = isFootprintPath(path)
  const placing = tool.action === placeFootprintAction
  return <div className="pcb-tools" role="toolbar" aria-label="PCB canvas tools">
    <label className="pcb-layer">
      <Layers2 aria-hidden="true" />
      <select aria-label="PCB layer" value={tool.pcbLayer} onChange={handlers.onLayer}>
        <option value="all">All layers</option>
        <option value="F">Front</option>
        <option value="B">Back</option>
      </select>
    </label>
    {footprint && <>
      {canPlaceFootprint(config, path) && <button type="button" aria-pressed={placing} onClick={handlers.onPlace}>
        <Crosshair /> Place footprint
      </button>}
      <button type="button" aria-label="Rotate footprint counterclockwise" title="Rotate footprint counterclockwise" data-pcb-turn={90} onClick={handlers.onRotate}><RotateCcw /></button>
      <button type="button" aria-label="Rotate footprint clockwise" title="Rotate footprint clockwise" data-pcb-turn={-90} onClick={handlers.onRotate}><RotateCw /></button>
    </>}
    {placing && <>
      <span className="pcb-help">Click the canvas to place the footprint.</span>
      <button type="button" aria-label="Cancel footprint placement" onClick={handlers.onCancel}><X /></button>
    </>}
  </div>
}
