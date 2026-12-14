import {
  visiblePcbLayer,
  type PcbArtwork as Art,
  type PcbPad,
  type PcbShape,
  type PcbText,
  type PcbVia,
} from '../models/pcb'

const strokePatterns: Readonly<Record<string, readonly number[]>> = {
  dash: [5, 3],
  dot: [1, 3],
  dash_dot: [5, 3, 1, 3],
  dash_dot_dot: [5, 3, 1, 3, 1, 3],
}

function dashArray(shape: PcbShape) {
  return strokePatterns[shape.style ?? '']
    ?.map((length) => length * shape.width)
    .join(' ')
}

export function PcbGraphic({ shape }: { shape: PcbShape }) {
  return (
    <path
      className="pcb-print"
      d={shape.d}
      strokeWidth={shape.width}
      strokeDasharray={dashArray(shape)}
      transform={shape.transform}
      data-filled={shape.filled}
      data-layer={shape.layer}
      data-pcb-feature={shape.kind}
      data-net={shape.net}
    />
  )
}

function PadPrimitives({ pad }: { pad: PcbPad }) {
  return pad.primitives?.map((shape, index) => (
    <path
      key={index}
      className="pcb-pad-primitive"
      d={shape.d}
      strokeWidth={shape.width}
      data-filled={shape.filled}
    />
  ))
}

function Pad({
  pad,
  layer,
  flipped,
}: {
  pad: PcbPad
  layer: string
  flipped: boolean
}) {
  const visible = pad.layers.filter((name) =>
    visiblePcbLayer(name, layer, flipped),
  )
  const isBack = visible.includes('B.Cu') && !visible.includes('F.Cu')
  return (
    <g
      transform={`translate(${pad.x} ${pad.y}) rotate(${pad.r})`}
      data-pcb-back={isBack}
      data-pcb-plated={pad.plated}
      data-net={pad.net}
      data-pad-number={pad.number}
    >
      {pad.profile ? (
        <path className="pcb-pad" d={pad.profile} />
      ) : (
        <rect
          className="pcb-pad"
          x={-pad.width / 2}
          y={-pad.height / 2}
          width={pad.width}
          height={pad.height}
          rx={pad.radius}
        />
      )}
      <PadPrimitives pad={pad} />
      {pad.drill && (
        <rect
          className="pcb-drill"
          x={pad.drill.x - pad.drill.width / 2}
          y={pad.drill.y - pad.drill.height / 2}
          width={pad.drill.width}
          height={pad.drill.height}
          rx={Math.min(pad.drill.width, pad.drill.height) / 2}
        />
      )}
    </g>
  )
}

function Via({ via }: { via: PcbVia }) {
  return (
    <g
      data-pcb-feature="via"
      data-net={via.net}
      transform={`translate(${via.x} ${via.y})`}
    >
      <circle className="pcb-via" r={via.size / 2} />
      {via.drill > 0 && <circle className="pcb-drill" r={via.drill / 2} />}
    </g>
  )
}

function PcbLabel({ text }: { text: PcbText }) {
  return (
    <text
      className="pcb-text"
      fontSize={text.size}
      data-layer={text.layer}
      transform={`translate(${text.x} ${text.y}) rotate(${text.r}) scale(${text.mirrored ? -1 : 1} 1)`}
      textAnchor={text.anchor ?? 'middle'}
      dominantBaseline={text.baseline ?? 'central'}
      fontWeight={text.bold ? 'bold' : undefined}
      fontStyle={text.italic ? 'italic' : undefined}
    >
      {text.value}
    </text>
  )
}

export function visibleArtwork(art: Art, layer: string, flipped: boolean) {
  const visible = (name: string) => visiblePcbLayer(name, layer, flipped)
  return {
    shapes: art.shapes.filter((shape) =>
      (shape.layers ?? [shape.layer]).some(visible),
    ),
    pads: art.pads.filter((pad) => pad.layers.some(visible)),
    texts: art.texts.filter((text) => visible(text.layer)),
    vias: art.vias?.filter((via) => via.layers.some(visible)),
  }
}

export function hasArtwork(art: Art) {
  return (
    art.shapes.length +
      art.pads.length +
      art.texts.length +
      (art.vias?.length ?? 0) >
    0
  )
}

export function PcbArtwork({
  art,
  layer,
  flipped,
}: {
  art: Art
  layer: string
  flipped: boolean
}) {
  return (
    <>
      {art.shapes
        .filter((shape) => shape.kind === 'zone-fill')
        .map((shape, index) => (
          <PcbGraphic key={index} shape={shape} />
        ))}
      {art.shapes
        .filter((shape) => shape.kind !== 'zone-fill')
        .map((shape, index) => (
          <PcbGraphic key={index} shape={shape} />
        ))}
      {art.pads.map((pad, index) => (
        <Pad key={index} pad={pad} layer={layer} flipped={flipped} />
      ))}
      {art.vias?.map((via, index) => (
        <Via key={index} via={via} />
      ))}
      {art.texts.map((text, index) => (
        <PcbLabel key={index} text={text} />
      ))}
    </>
  )
}
