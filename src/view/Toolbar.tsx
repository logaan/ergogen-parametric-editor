import { Undo2, Redo2, Plus, Trash2, Scan } from 'lucide-react'
import type { editorHandlers } from '../controllers/editor'

type Props = {
  handlers: ReturnType<typeof editorHandlers>
  selected: boolean
  undo: boolean
  redo: boolean
  pending: boolean
}

export function Toolbar({ handlers, selected, undo, redo, pending }: Props) {
  return (
    <div role="toolbar" aria-label="Points" className="toolbar">
      <button title="Undo" disabled={!undo || pending} onClick={handlers.undo}>
        <Undo2 />
      </button>
      <button title="Redo" disabled={!redo || pending} onClick={handlers.redo}>
        <Redo2 />
      </button>
      <i />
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
      <span>
        <Scan />
        Points
      </span>
    </div>
  )
}
