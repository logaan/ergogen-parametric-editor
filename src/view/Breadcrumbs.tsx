import { ChevronRight, CornerLeftUp } from 'lucide-react'
import type { Tool } from '../controllers/tools'
import type { hierarchyHandlers } from '../controllers/hierarchy'
import './breadcrumbs.css'

export function Breadcrumbs({
  tool,
  handlers,
  keyboard,
  onExit,
  showZones = true,
}: {
  keyboard?: string
  onExit?: () => void
  showZones?: boolean
  tool: Tool
  handlers: ReturnType<typeof hierarchyHandlers>
}) {
  const { focus } = tool
  return (
    <div role="group" className="crumbs" aria-label="Editing level">
      {keyboard && (
        <>
          <button
            title="Exit keyboard (Esc when nothing is selected)"
            onClick={onExit}
          >
            Keyboards
          </button>
          <ChevronRight />
          <strong>{keyboard}</strong>
          {showZones && <ChevronRight />}
        </>
      )}
      {showZones && (
        <button
          title="Show zones"
          data-level="[]"
          onClick={handlers.level}
          aria-pressed={focus.length < 3}
        >
          Zones
        </button>
      )}
      {focus.length >= 3 && (
        <>
          <ChevronRight />
          <button
            title={`Show rows and columns in ${focus[2]}`}
            data-level={JSON.stringify(focus.slice(0, 3))}
            onClick={handlers.level}
            aria-pressed={focus.length === 3}
          >
            {focus[2]}
          </button>
        </>
      )}
      {focus.length >= 5 && (
        <>
          <ChevronRight />
          <strong aria-current="location">{focus[4]}</strong>
        </>
      )}
      {focus.length >= 3 && (
        <button
          aria-label="Exit group"
          onClick={handlers.up}
          title="Exit group (Esc when nothing is selected)"
        >
          <CornerLeftUp aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
