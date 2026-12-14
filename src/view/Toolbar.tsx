import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Undo2, Redo2 } from 'lucide-react'
import type { editorHandlers } from '../controllers/editor'

type Props = {
  toggleLayers: () => void
  layersVisible: boolean
  crumbs: React.ReactNode
  toggleDetails: () => void
  detailsVisible: boolean
  tools: React.ReactNode
  handlers: ReturnType<typeof editorHandlers>
  undo: boolean
  redo: boolean
  pending: boolean
}

export function Toolbar({
  toggleLayers,
  layersVisible,
  crumbs,
  toggleDetails,
  detailsVisible,
  tools,
  handlers,
  undo,
  redo,
  pending,
}: Props) {
  const layersLabel = layersVisible ? 'Hide layers' : 'Show layers'
  const detailsLabel = detailsVisible ? 'Hide details' : 'Show details'
  return (
    <>
      <div role="toolbar" aria-label="Editor" className="toolbar">
        <button
          type="button"
          title={layersLabel + ' (L)'}
          aria-label={layersLabel}
          aria-keyshortcuts="L"
          aria-controls={layersVisible ? 'layer-pane' : undefined}
          aria-pressed={layersVisible}
          onClick={toggleLayers}
        >
          {layersVisible ? <PanelLeftClose /> : <PanelLeftOpen />}
        </button>
        <button
          type="button"
          title="Undo (Mod+Z)"
          disabled={!undo || pending}
          onClick={handlers.undo}
        >
          <Undo2 />
        </button>
        <button
          type="button"
          title="Redo (Mod+Shift+Z or Mod+Y)"
          disabled={!redo || pending}
          onClick={handlers.redo}
        >
          <Redo2 />
        </button>
        {crumbs}
        <button
          type="button"
          className="details-toggle"
          title={detailsLabel + ' (Shift+L)'}
          aria-label={detailsLabel}
          aria-keyshortcuts="Shift+L"
          aria-controls={detailsVisible ? 'details-pane' : undefined}
          aria-pressed={detailsVisible}
          onClick={toggleDetails}
        >
          {detailsVisible ? <PanelRightClose /> : <PanelRightOpen />}
        </button>
      </div>
      {tools}
    </>
  )
}
