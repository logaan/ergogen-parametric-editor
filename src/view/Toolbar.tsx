import { Undo2, Redo2, Plus, Trash2 } from 'lucide-react'
import type { editorHandlers } from '../controllers/editor'

type Props = {
  crumbs: React.ReactNode
  modes: React.ReactNode
  tools: React.ReactNode
  handlers: ReturnType<typeof editorHandlers>
  selected: boolean
  undo: boolean
  redo: boolean
  pending: boolean
}

export function Toolbar({
  crumbs,
  modes,
  tools,
  handlers,
  selected,
  undo,
  redo,
  pending,
}: Props) {
  return (
    <>
      <div role="toolbar" aria-label="Editor" className="toolbar">
        <button
          title="Undo"
          disabled={!undo || pending}
          onClick={handlers.undo}
        >
          <Undo2 />
        </button>
        <button
          title="Redo"
          disabled={!redo || pending}
          onClick={handlers.redo}
        >
          <Redo2 />
        </button>
        <i />
        {modes}
        {crumbs}
      </div>
      {tools ?? (
        <div className="workspace-tools">
          <button onClick={handlers.add} disabled={pending}>
            <Plus />
            Add zone
          </button>
          <button
            onClick={handlers.remove}
            disabled={!selected || pending}
            title="Skip selected point"
          >
            <Trash2 />
            Skip point
          </button>
        </div>
      )}
    </>
  )
}
