import { PanelLeft, Undo2, Redo2 } from 'lucide-react'
import type { editorHandlers } from '../controllers/editor'

type Props = {
  toggleLayers: () => void
  layersVisible: boolean
  crumbs: React.ReactNode
  panelSwitch: React.ReactNode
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
  panelSwitch,
  tools,
  handlers,
  undo,
  redo,
  pending,
}: Props) {
  return (
    <>
      <div role="toolbar" aria-label="Editor" className="toolbar">
        <button
          type="button"
          title="Toggle layers (L)"
          aria-label="Toggle layers"
          aria-keyshortcuts="L"
          aria-controls={layersVisible ? 'layer-pane' : undefined}
          aria-pressed={layersVisible}
          onClick={toggleLayers}
        >
          <PanelLeft />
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
        <i />
        {panelSwitch}
        {crumbs}
      </div>
      {tools}
    </>
  )
}
