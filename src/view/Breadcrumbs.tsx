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
        data-level='["points"]'
        onClick={handlers.level}
        aria-pressed={focus.length === 1}
      >
        Zones
      </button>
      <ChevronRight />
      <button
        data-level="[]"
        onClick={handlers.level}
        aria-pressed={!focus.length}
      >
        Columns
      </button>
      {focus.length >= 3 && (
        <>
          <ChevronRight />
          <button
            data-level={JSON.stringify(focus.slice(0, 3))}
            onClick={handlers.level}
          >
            {focus[2]}
          </button>
        </>
      )}
      {focus.length >= 5 && (
        <>
          <ChevronRight />
          <strong>{focus[4]}</strong>
        </>
      )}
      {focus.length >= 3 && (
        <button onClick={handlers.up} title="Exit group">
          <CornerLeftUp />
        </button>
      )}
    </div>
  )
}
