import { Set } from 'immutable'
import { Crosshair, Layers2, RotateCcw, RotateCw, X } from 'lucide-react'
import { canPlaceFootprint, pcbDrag, type pcbHandlers } from '../controllers/pcb'
import type { ToolProps } from '../controllers/tools'
import {
  groupPath, isFootprintPath, pcbOutlinePath, placeFootprintAction, previewFootprint, visiblePcbLayer,
  type Pcb as PcbBoard, type PcbFootprint, type PcbPad, type PcbPose, type PcbText,
} from '../models/pcb'
import { isHidden } from '../models/visibility'
import type { Path } from '../models/tree'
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

function FootprintText({ text }: { text: PcbText }) {
  return <text className="pcb-text" fontSize={text.size} data-layer={text.layer}
    transform={`translate(${text.x} ${text.y}) rotate(${text.r}) scale(${text.mirrored ? -1 : 1} 1)`}
    textAnchor="middle" dominantBaseline="central">{text.value}</text>
}

function hasFootprintArt(footprint: PcbFootprint) {
  return footprint.pads.length + footprint.shapes.length + footprint.texts.length > 0
}

function pcbAppearance(path: Path, faded: Set<string>, outlined: Set<string>) {
  const outline = isHidden(outlined, path)
  return {
    'data-outlined-pcb-art': outline || undefined,
    'data-faded-pcb-art': !outline && isHidden(faded, path) || undefined,
  }
}

function Footprint({ footprint, path, layer, flipped, selected, artwork, handles, delta }: Readonly<{
  footprint: PcbFootprint
  path: Path
  layer: string
  flipped: boolean
  selected: boolean
  artwork: ReturnType<typeof pcbAppearance>
  handles?: boolean
  delta?: PcbPose
}>) {
  const { x, y, r } = previewFootprint(footprint, delta)
  const pads = footprint.pads.filter(pad => pad.layers.some(value => visiblePcbLayer(value, layer, flipped)))
  const shapes = footprint.shapes.filter(shape => visiblePcbLayer(shape.layer, layer, flipped))
  const texts = footprint.texts.filter(text => visiblePcbLayer(text.layer, layer, flipped))
  const hasArt = pads.length || shapes.length || texts.length
  const rotateOffset = Math.min(-9, ...pads.map(pad => pad.y - pad.height / 2 - 4))
  if (handles) return (
    <g transform={`translate(${x} ${-y}) rotate(${-r})`} className="pcb-turn"
      data-footprint-group={footprint.group} data-layer-path={JSON.stringify(path)}
      data-footprint-index={footprint.index} data-rotate-footprint="true" aria-hidden="true">
      <title>Rotate footprint ([ or ])</title>
      <path d={`M 0 -2.4 V ${rotateOffset}`} />
      <circle className="pcb-turn-target" cy={rotateOffset} r={3} />
      <circle className="pcb-turn-grip" cy={rotateOffset} r={1.2} />
    </g>
  )
  const showEmpty = layer === 'all' && !hasFootprintArt(footprint)
  if (!hasArt && !selected && !showEmpty) return null
  return <g className="pcb-footprint" data-footprint-group={footprint.group}
    data-footprint-index={footprint.index} data-selected={selected} data-layer-path={JSON.stringify(path)}
    transform={`translate(${x} ${-y}) rotate(${-r})`}
    role="button" tabIndex={0} aria-pressed={selected}
    aria-label={`${footprint.group} placement ${footprint.index + 1}`}>
    <title>{footprint.group} placement {footprint.index + 1} · Select (Enter or Space)</title>
    <g {...artwork}>
      {shapes.map((shape, index) => <path key={index} className="pcb-print"
        d={shape.d} strokeWidth={Math.max(.12, shape.width)}
        data-filled={shape.filled} data-layer={shape.layer} />)}
      {pads.map((pad, index) => <Pad key={index} pad={pad} />)}
      {texts.map((text, index) => <FootprintText key={index} text={text} />)}
    </g>
    <circle className="pcb-center-target" r={3} />
    {(selected || !hasArt) && <path className="pcb-origin" d="M -2.4 0 H 2.4 M 0 -2.4 V 2.4" />}

  </g>
}

type SceneProps = Props & { hidden: Set<string>; faded?: Set<string>; outlined?: Set<string>; editing: boolean; flipped: boolean }

function BoardLayers({ pcb, config, path, tool, hidden, faded = Set<string>(), outlined = Set<string>(), flipped, handles }: SceneProps & { pcb: PcbBoard; handles?: boolean }) {
  const { name } = pcb
  const active = path[0] === 'pcbs' && path[1] === name
  const group = active && isFootprintPath(path) ? String(path[3]) : undefined
  const drag = pcbDrag(tool)
  const preview = drag?.path[1] === name ? drag.preview : undefined
  const selected = tool.selection.filter(item => item[0] === 'pcbs' && item[1] === name)
  const selectedFootprints = selected.filter(isFootprintPath).map(item => String(item[3])).toSet()
  const selectedOutlines = selected.filter(item => item[2] === 'outlines').map(item => String(item[3])).toSet()
  const side = active ? tool.pcbLayer : 'all'
  return (
    <g data-pcb-name={name}>
      {!handles && pcb.outlines.slice().reverse().map(outline => {
        const target = pcbOutlinePath(config, name, outline.name)
        if (!visiblePcbLayer(outline.layer, side, flipped) || isHidden(hidden, target)) return null
        return <path key={outline.name} className="pcb-outline" data-pcb-outline="true" data-pcb-edge={outline.name}
          data-layer-path={JSON.stringify(target)}
          data-selected={selectedOutlines.has(outline.name)}
          {...pcbAppearance(target, faded, outlined)}
          d={outline.d} role="button" tabIndex={0} aria-label={`${outline.name}, ${outline.layer}`}>
          <title>{outline.name}, {outline.layer} · Select (Enter or Space)</title>
        </path>
      })}
      {pcb.footprints.slice().reverse().map(footprint => {
        const target = groupPath(config, name, footprint.group)
        if (isHidden(hidden, target)) return null
        if (handles && (footprint.group !== group || footprint.index !== tool.instance)) return null
        return <Footprint key={`${footprint.group}:${footprint.index}`} path={target}
          footprint={footprint} layer={side} flipped={flipped}
          selected={footprint.group === group || selectedFootprints.has(footprint.group)}
          artwork={pcbAppearance(target, faded, outlined)}
          handles={handles}
          delta={preview?.get(footprint.group)} />
      })}
    </g>
  )
}

export function Pcb(props: SceneProps & { handles?: boolean }) {
  const { board, handlers, hidden, handles, editing } = props
  if (handles && !editing) return null
  return <g className="pcb-overlay" data-scene-layer={handles ? undefined : "pcbs"} onPointerDown={handlers.onPointerDown} onPointerMove={handlers.onPointerMove}
    onPointerUp={handlers.onPointerUp} onPointerCancel={handlers.onPointerCancel}
    onLostPointerCapture={handlers.onPointerCancel} onKeyDown={handlers.onKeyDown}>
    {board.pcb.slice().reverse().map(pcb =>
      !isHidden(hidden, ['pcbs', pcb.name]) && <BoardLayers key={pcb.name} {...props} pcb={pcb} />)}
  </g>
}

export function PcbPlacement({ tool, hidden, editing, handlers }: SceneProps) {
  if (!editing || tool.action !== placeFootprintAction || isHidden(hidden, tool.path)) return null
  return <g onPointerDown={handlers.onPointerDown}>
    <rect className="pcb-placement-target" x={-1000000} y={-1000000} width={2000000} height={2000000} />
  </g>
}

export function PcbTools({ config, path, tool, handlers }: Props) {
  if (path[0] !== 'pcbs' || path[1] === undefined) return null
  const footprint = isFootprintPath(path)
  const placing = tool.action === placeFootprintAction
  return <div className="pcb-tools" role="toolbar" aria-label="PCB canvas tools">
    <label className="pcb-layer">
      <Layers2 aria-hidden="true" />
      <select aria-label="PCB layer" title="Show the facing silkscreen or inspect front or back layers on this PCB" value={tool.pcbLayer} onChange={handlers.onLayer}>
        <option value="all">Board view</option>
        <option value="F">Front</option>
        <option value="B">Back</option>
      </select>
    </label>
    {footprint && <>
      {canPlaceFootprint(config, path) && <button type="button" aria-pressed={placing} title="Place footprint (Shift+P)" aria-keyshortcuts="Shift+P" onClick={handlers.onPlace}>
        <Crosshair /> Place footprint
      </button>}
      <button type="button" aria-label="Rotate footprint counterclockwise" title="Rotate footprint counterclockwise ([)" aria-keyshortcuts="[" data-pcb-turn={90} onClick={handlers.onRotate}><RotateCcw /></button>
      <button type="button" aria-label="Rotate footprint clockwise" title="Rotate footprint clockwise (])" aria-keyshortcuts="]" data-pcb-turn={-90} onClick={handlers.onRotate}><RotateCw /></button>
    </>}
    {placing && <>
      <span className="pcb-help">Click the canvas to place the footprint.</span>
      <button type="button" aria-label="Cancel footprint placement" title="Cancel footprint placement (Escape)" aria-keyshortcuts="Escape" onClick={handlers.onCancel}><X /></button>
    </>}
  </div>
}
