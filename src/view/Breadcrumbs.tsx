import { ChevronRight, CornerLeftUp } from 'lucide-react'
import type { Tool } from '../controllers/tools'
import type { hierarchyHandlers } from '../controllers/hierarchy'

export function Breadcrumbs({
  tool,
  handlers,
}: {
  tool: Tool
  handlers: ReturnType<typeof hierarchyHandlers>
}) {
  const { focus } = tool
  return (
    <div className="crumbs" aria-label="Editing level">
      <button
        title="Show zones"
        data-level="[]"
        onClick={handlers.level}
        aria-pressed={focus.length < 3}
      >
        Zones
      </button>
      {focus.length >= 3 && (
        <>
          <ChevronRight />
          <button
            title={`Show columns in ${focus[2]}`}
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
          onClick={handlers.up}
          title="Exit group (Esc when nothing is selected)"
        >
          <CornerLeftUp />
        </button>
      )}
    </div>
  )
}
