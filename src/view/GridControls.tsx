import { Grid3X3, Magnet } from 'lucide-react'
import { type gridHandlers } from '../controllers/grid'
import { minorSpacing, type Grid } from '../models/grid'

type Props = Readonly<{ grid: Grid; handlers: ReturnType<typeof gridHandlers> }>
type PanelProps = Props & Readonly<{ visible: boolean; onGrid: () => void }>
export function GridControls({ grid, handlers, visible, onGrid }: PanelProps) {
  if (!grid.expanded) return null
  const spacing = minorSpacing(grid)
  return (
    <section
      id="canvas-grid-settings"
      className="canvas-grid-panel"
      aria-labelledby="canvas-grid-heading"
    >
      <h2 id="canvas-grid-heading">Grid settings</h2>
      <div className="canvas-grid-toggles">
        <button
          type="button"
          title="Show the grid inside entered zones (G)"
          aria-keyshortcuts="G"
          aria-pressed={visible}
          onClick={onGrid}
        >
          <Grid3X3 aria-hidden="true" />
          Show grid
        </button>
        <button
          type="button"
          title="Snap to grid (S)"
          aria-keyshortcuts="S"
          aria-pressed={grid.snap}
          onClick={handlers.toggleSnap}
        >
          <Magnet aria-hidden="true" />
          Snap to grid
        </button>
      </div>
      <fieldset className="canvas-grid-divisions">
        <legend>Minor grid spacing</legend>
        <div>
          {[4, 8, 10].map((count) => (
            <label
              key={count}
              title={`Divide each major grid interval into ${count} parts`}
            >
              <input
                type="radio"
                name="canvas-grid-divisions"
                title={`Divide each major grid interval into ${count} parts`}
                value={count}
                checked={grid.divisions === count}
                onChange={handlers.onDivisions}
                onKeyDown={handlers.onDiscreteKey}
              />
              <span>1/{count}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <output aria-label="Minor grid dimensions">
        {Number(spacing.x.toPrecision(9))} × {Number(spacing.y.toPrecision(9))}{' '}
        mm
      </output>
    </section>
  )
}
