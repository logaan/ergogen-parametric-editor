import type { PanelResize as Panel } from '../controllers/panelResize'
import './panelResize.css'

type Props = Readonly<{
  side: 'layers' | 'details'
  panel: Panel
}>

export function PanelResize({ side, panel }: Props) {
  const name = side === 'layers' ? 'Layers' : 'Details'
  return (
    <div
      className={`panel-resize panel-resize-${side}`}
      role="separator"
      tabIndex={0}
      aria-label={`${name} panel width`}
      aria-orientation="vertical"
      aria-controls={side === 'layers' ? 'layer-pane' : 'details-pane'}
      aria-valuenow={panel.width}
      aria-valuemin={panel.min}
      aria-valuemax={panel.max}
      title={`Resize ${name} panel. Drag or use Left and Right Arrow to resize, Home or End for minimum or maximum width. Double-click to reset width.`}
      {...panel.handlers}
    />
  )
}
