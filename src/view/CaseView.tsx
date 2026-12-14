import { Box, Focus, Minus, Move3d, Plus, Rotate3D, Square } from 'lucide-react'
import type { RefCallback } from 'react'
import type { caseViewer } from '../controllers/caseViewer'
import {
  axes,
  axisNames,
  axisOrientation,
  axisTip,
  type AxisGuide,
  type Projection,
} from '../models/caseCamera'
import { round } from '../models/shapes'
import './caseView.css'

type View = ReturnType<typeof caseViewer>

export type CaseViewProps = Readonly<{
  view: View
  attach: RefCallback<HTMLCanvasElement>
}>

function ModeButton({ view, mode }: Readonly<{ view: View; mode: View['mode'] }>) {
  const shift = mode === 'shift'
  const label = shift ? 'Move part' : 'Rotate part'
  return (
    <button
      type="button"
      data-case-mode={mode}
      title={shift ? 'Show X, Y, and Z translation handles' : 'Show X, Y, and Z rotation rings'}
      aria-pressed={view.mode === mode}
      onClick={view.onChangeMode}
    >
      {shift ? <Move3d /> : <Rotate3D />}
      {label}
    </button>
  )
}

export function CasePlanButton({ view }: Readonly<{ view: View }>) {
  const label = view.plan ? '3D case' : 'Plan view'
  return (
    <button
      type="button"
      className="case-plan-button"
      title={view.plan ? 'Show the assembled 3D case' : 'Show the plan view and extrusion handles'}
      onClick={view.onTogglePlan}
    >
      {view.plan ? <Box /> : <Square />}
      {label}
    </button>
  )
}

function TransformAxis({ guide, view }: Readonly<{ guide: AxisGuide; view: View }>) {
  const rotation = view.mode === 'rotate'
  const name = axisNames[guide.axis]
  const label = rotation ? `Rotate about ${name}` : `Move along ${name}`
  const tooltip = `${label} · Drag or use arrow keys · Shift+drag for fine control · Shift+arrows for larger steps`
  const value = view.part?.[view.mode][guide.axis] ?? 0
  const { center } = guide
  const tip = axisTip(guide, view.mode)
  const active = view.drag?.kind === 'axis' && view.drag.guide.axis === guide.axis
  return (
    <g
      className="case-axis"
      data-case-axis={guide.axis}
      data-active={active || undefined}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={Math.min(value, -1000000)}
      aria-valuemax={Math.max(value, 1000000)}
      aria-valuetext={`${round(value)} ${rotation ? 'degrees' : 'millimeters'}`}
      aria-keyshortcuts="ArrowDown ArrowLeft ArrowUp ArrowRight Shift+ArrowDown Shift+ArrowLeft Shift+ArrowUp Shift+ArrowRight"
    >
      <title>{tooltip}</title>
      {rotation
        ? <polygon className="case-axis-line" points={guide.ring} />
        : <line className="case-axis-line" x1={center.x} y1={center.y} x2={tip.x} y2={tip.y} />}
      <circle className="case-axis-hit" cx={tip.x} cy={tip.y} r=".05" />
      <circle className="case-axis-knob" cx={tip.x} cy={tip.y} r=".033" />
      <text className="case-axis-label" x={tip.x} y={tip.y}>{name}</text>
    </g>
  )
}

function Orientation({ projection }: Readonly<{ projection: Projection }>) {
  const directions = axisOrientation(projection)
  return (
    <svg className="case-orientation" viewBox="-1.35 -1.35 2.7 2.7" aria-hidden="true">
      {axes.map((axis) => {
        const { x, y } = directions[axis]
        return (
          <g key={axis} data-case-axis={axis}>
            <line x1={0} y1={0} x2={x * 0.8} y2={y * 0.8} />
            <text x={x} y={y}>{axisNames[axis]}</text>
          </g>
        )
      })}
      <circle r=".07" />
    </svg>
  )
}

function CaseViewTools({ view }: Readonly<{ view: View }>) {
  return (
    <div className="case-view-tools" role="group" aria-label="Case viewer controls">
      <button type="button" title="Zoom out (minus on the preview)" aria-label="Zoom out" onClick={view.onZoomOut}>
        <Minus />
      </button>
      <button type="button" title="Zoom in (plus on the preview)" aria-label="Zoom in" onClick={view.onZoomIn}>
        <Plus />
      </button>
      <button type="button" title="Fit the case and reset the viewing angle" aria-label="Fit case" onClick={view.onFit}>
        <Focus />
      </button>
    </div>
  )
}

export function CaseView({ view, attach }: CaseViewProps) {
  return (
    <div className="case-workspace" aria-label={`Case ${view.name}`}>
      <div
        ref={view.wheelRef}
        className="case-scene"
        tabIndex={0}
        role="group"
        title="Orbit the case (drag or use arrow keys) · Zoom (wheel or plus/minus) · Cancel drag (Escape)"
        aria-label="Orbit and zoom case preview"
        aria-keyshortcuts="ArrowDown ArrowLeft ArrowUp ArrowRight + - Escape"
        data-drag={view.drag?.kind}
        onPointerDown={view.onPointerDown}
        onPointerMove={view.onPointerMove}
        onPointerUp={view.onPointerUp}
        onPointerCancel={view.onPointerCancel}
        onLostPointerCapture={view.onPointerCancel}
        onKeyDown={view.onKeyDown}
      >
        <canvas className="case-canvas" ref={attach} width={1600} height={1600} aria-hidden="true" />
        <p className="case-renderer-error" role="status">WebGL is unavailable. Open Plan view to continue editing.</p>
        {view.message && <p className="case-view-status" role="status">{view.message}</p>}
        <svg className="case-gizmos" viewBox="-1 -1 2 2" aria-label="Case transform handles">
          {view.guides[0] && (
            <circle
              className="case-pivot"
              r=".015"
              cx={view.guides[0].center.x}
              cy={view.guides[0].center.y}
            />
          )}
          {view.guides.map((guide) => <TransformAxis key={guide.axis} guide={guide} view={view} />)}
        </svg>
      </div>
      <Orientation projection={view.drawing.projection} />
      <div className="case-view-header">
        <span className="case-view-name"><Box />{view.name}</span>
        <CasePlanButton view={view} />
      </div>
      {view.part && view.guides.length > 0 && (
        <div className="case-transform-tools" role="group" aria-label="Selected part transform handles">
          <ModeButton view={view} mode="shift" />
          <ModeButton view={view} mode="rotate" />
        </div>
      )}
      <CaseViewTools view={view} />
    </div>
  )
}
