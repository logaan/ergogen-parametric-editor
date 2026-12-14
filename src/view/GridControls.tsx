import { Grid3X3, Magnet } from 'lucide-react'
import { gridDimensionLimits, type gridHandlers } from '../controllers/grid'
import { minorSpacing, presets, type Grid } from '../models/grid'

type Props = Readonly<{ grid: Grid; handlers: ReturnType<typeof gridHandlers> }>
type PanelProps = Props & Readonly<{ visible: boolean; onGrid: () => void }>
type Dimension = 'width' | 'height'

function DimensionField({ grid, handlers, axis }: Props & { axis: Dimension }) {
  const name = axis === 'width' ? 'Width' : 'Height'
  const draft = axis === 'width' ? grid.widthDraft : grid.heightDraft
  return (
    <label className="canvas-grid-field">
      {name}
      <span className="canvas-grid-input">
        <input
          type="number"
          inputMode="decimal"
          aria-label={`Grid ${axis} (mm)`}
          title={`Set grid ${axis} in mm (Enter to apply, Esc to reset)`}
          aria-describedby="canvas-grid-error"
          required
          min={gridDimensionLimits.min}
          max={gridDimensionLimits.max}
          step="any"
          disabled={grid.preset !== 'custom'}
          data-dimension={axis}
          value={draft ?? grid[axis]}
          onChange={handlers.onDimension}
          onBlur={handlers.onDimensionBlur}
          onKeyDown={handlers.onDimensionKey}
        />
        <span aria-hidden="true">mm</span>
      </span>
    </label>
  )
}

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
          title="Toggle grid (G)"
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
      <label className="canvas-grid-field">
        Major grid preset
        <select
          autoFocus
          aria-label="Major grid preset"
          title="Choose the major grid spacing"
          value={grid.preset}
          onChange={handlers.onPreset}
          onKeyDown={handlers.onDiscreteKey}
        >
          {Object.entries(presets).map(([value, preset]) => (
            <option key={value} value={value}>
              {preset.label}
            </option>
          ))}
        </select>
      </label>
      <div className="canvas-grid-fields">
        <DimensionField axis="width" grid={grid} handlers={handlers} />
        <DimensionField axis="height" grid={grid} handlers={handlers} />
      </div>
      <p id="canvas-grid-error" className="canvas-grid-error" role="status">
        Enter a value from 0.01 to 10,000 mm.
      </p>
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
