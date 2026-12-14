import { Set } from 'immutable'
import { Crosshair, Layers2, RotateCcw, RotateCw, X } from 'lucide-react'
import { canPlaceFootprint, pcbDrag, type pcbHandlers } from '../controllers/pcb'
import type { ToolProps } from '../controllers/tools'
import {
  groupPath, isFootprintPath, pcbOutlinePath, placeFootprintAction, previewFootprint, visiblePcbLayer,
  type Pcb as PcbBoard, type PcbArtwork as Art, type PcbFootprint, type PcbPose,
} from '../models/pcb'
import { isHidden } from '../models/visibility'
import { hasArtwork, PcbArtwork, PcbGraphic, visibleArtwork } from './PcbArtwork'
import type { Path } from '../models/tree'
import './pcb.css'

type Props = ToolProps & { handlers: ReturnType<typeof pcbHandlers> }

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
  const visible = visibleArtwork(footprint, layer, flipped)
  const hasArt = hasArtwork(visible)
  const rotateOffset = Math.min(-9, ...visible.pads.map(pad => pad.y - pad.height / 2 - 4))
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
  const showEmpty = layer === 'all' && !hasArtwork(footprint)
  if (!hasArt && !selected && !showEmpty) return null
  return <g className="pcb-footprint" data-footprint-group={footprint.group}
    data-footprint-index={footprint.index} data-selected={selected} data-layer-path={JSON.stringify(path)}
    transform={`translate(${x} ${-y}) rotate(${-r})`}
    role="button" tabIndex={0} aria-pressed={selected}
    aria-label={`${footprint.group} placement ${footprint.index + 1}`}>
    <title>{footprint.group} placement {footprint.index + 1} · Select (Enter or Space)</title>
    <g {...artwork}>
      <PcbArtwork art={visible} layer={layer} flipped={flipped} />
    </g>
    <circle className="pcb-center-target" r={3} />
    {(selected || !hasArt) && <path className="pcb-origin" d="M -2.4 0 H 2.4 M 0 -2.4 V 2.4" />}

  </g>
}

type SceneProps = Props & { hidden: Set<string>; faded?: Set<string>; outlined?: Set<string>; editing: boolean; flipped: boolean }

function visibleBoardLayer(pcb: PcbBoard | undefined, layer: string) {
  return ['all', 'F', 'B'].includes(layer) || pcb?.layers?.includes(layer) ? layer : 'all'
}

function BoardOutline({ outline, target, layer, selected, appearance, flipped }: {
  outline: PcbBoard['outlines'][number]
  target: Path
  layer: string
  selected: boolean
  appearance: ReturnType<typeof pcbAppearance>
  flipped: boolean
}) {
  const shapes = outline.shapes?.filter(shape => visiblePcbLayer(shape.layer, layer, flipped))
  const d = shapes ? shapes.map(shape => shape.d).join(' ') : outline.d
  if (!d || (!shapes && !visiblePcbLayer(outline.layer, layer, flipped))) return null
  return (
    <g {...appearance}>
      {shapes?.map((shape, index) => <PcbGraphic key={index} shape={shape} />)}
      <path className="pcb-outline" data-pcb-outline="true" data-pcb-edge={outline.name}
        data-layer-path={JSON.stringify(target)}
        data-generated={Boolean(shapes) || undefined}
        data-selected={selected}
        d={d} role="button" tabIndex={0} aria-label={`${outline.name}, ${outline.layer}`}>
        <title>{`${outline.name}, ${outline.layer} · Select (Enter or Space)`}</title>
      </path>
    </g>
  )
}

function BoardArtwork({ art, side, flipped, appearance }: {
  art: Art
  side: string
  flipped: boolean
  appearance: ReturnType<typeof pcbAppearance>
}) {
  const visible = visibleArtwork(art, side, flipped)
  if (!hasArtwork(visible)) return null
  return (
    <g className="pcb-board-artwork" {...appearance}>
      <PcbArtwork art={visible} layer={side} flipped={flipped} />
    </g>
  )
}

function BoardLayers({ pcb, config, path, tool, hidden, faded = Set<string>(), outlined = Set<string>(), flipped, handles }: SceneProps & { pcb: PcbBoard; handles?: boolean }) {
  const { name } = pcb
  const active = path[0] === 'pcbs' && path[1] === name
  const group = active && isFootprintPath(path) ? String(path[3]) : undefined
  const drag = pcbDrag(tool)
  const preview = drag?.path[1] === name ? drag.preview : undefined
  const selected = tool.selection.filter(item => item[0] === 'pcbs' && item[1] === name)
  const selectedFootprints = selected.filter(isFootprintPath).map(item => String(item[3])).toSet()
  const selectedOutlines = selected.filter(item => item[2] === 'outlines').map(item => String(item[3])).toSet()
  const side = active ? visibleBoardLayer(pcb, tool.pcbLayer) : 'all'
  return (
    <g data-pcb-name={name}>
      {!handles && pcb.artwork && (
        <BoardArtwork art={pcb.artwork} side={side} flipped={flipped}
          appearance={pcbAppearance(['pcbs', name], faded, outlined)} />
      )}
      {!handles && pcb.outlines.slice().reverse().map(outline => {
        const target = pcbOutlinePath(config, name, outline.name)
        if (isHidden(hidden, target)) return null
        return <BoardOutline key={outline.name} outline={outline} target={target} layer={side}
          selected={selectedOutlines.has(outline.name)} appearance={pcbAppearance(target, faded, outlined)}
          flipped={flipped} />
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

export function PcbTools({ board, config, path, tool, handlers }: Props) {
  if (path[0] !== 'pcbs' || path[1] === undefined) return null
  const pcb = board.pcb.find(item => item.name === path[1])
  const footprint = isFootprintPath(path)
  const placing = tool.action === placeFootprintAction
  return <div className="pcb-tools" role="toolbar" aria-label="PCB canvas tools">
    <label className="pcb-layer">
      <Layers2 aria-hidden="true" />
      <select aria-label="PCB layer" title="Inspect the PCB by side or show a single generated layer" value={visibleBoardLayer(pcb, tool.pcbLayer)} onChange={handlers.onLayer}>
        <option value="all">Board view</option>
        <option value="F">Front</option>
        <option value="B">Back</option>
        {!!pcb?.layers?.length && (
          <optgroup label="Generated layers">
            {pcb.layers.map(layer => <option key={layer}>{layer}</option>)}
          </optgroup>
        )}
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
