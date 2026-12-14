import type {
  ChangeEvent,
  Dispatch,
  FocusEvent,
  KeyboardEvent,
  SetStateAction,
} from 'react'
import { presets, setPreset, type Grid, type Preset } from '../models/grid'

export const gridDimensionLimits = { min: 0.01, max: 10000 } as const

const drafts = { width: 'widthDraft', height: 'heightDraft' } as const
type Dimension = keyof typeof drafts

function dimension(input: HTMLInputElement): Dimension {
  return input.dataset.dimension === 'height' ? 'height' : 'width'
}

function dimensionValue(draft: string) {
  const value = Number(draft)
  if (value >= gridDimensionLimits.min && value <= gridDimensionLimits.max)
    return value
}

export function gridHandlers(
  grid: Grid,
  setGrid: Dispatch<SetStateAction<Grid>>,
) {
  function toggleSnap() {
    setGrid((current) => current.set('snap', !current.snap))
  }

  function toggleControls() {
    setGrid((current) => current.set('expanded', !current.expanded))
  }

  function onPreset(event: ChangeEvent<HTMLSelectElement>) {
    const preset = event.currentTarget.value
    if (Object.hasOwn(presets, preset))
      setGrid((current) => setPreset(current, preset as Preset))
  }

  function onDivisions(
    event: ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    const count = Number(event.currentTarget.value)
    if (count === 4 || count === 8 || count === 10)
      setGrid((current) => current.set('divisions', count))
  }

  function onDimension(event: ChangeEvent<HTMLInputElement>) {
    if (grid.preset !== 'custom') return
    const input = event.currentTarget
    const field = drafts[dimension(input)]
    const value = input.value
    setGrid((current) => current.set(field, value))
  }

  function commit(field: Dimension) {
    setGrid((current) => {
      const draft = current.get(drafts[field])
      if (current.preset !== 'custom' || draft === null) return current
      const value = dimensionValue(draft)
      return value === undefined
        ? current
        : current.set(field, value).set(drafts[field], null)
    })
  }

  function onDimensionBlur(event: FocusEvent<HTMLInputElement>) {
    commit(dimension(event.currentTarget))
  }

  function onDimensionKey(event: KeyboardEvent<HTMLInputElement>) {
    if (
      event.nativeEvent.isComposing ||
      !['Enter', 'Escape'].includes(event.key)
    )
      return
    event.preventDefault()
    event.stopPropagation()
    const field = dimension(event.currentTarget)
    if (event.key === 'Enter') commit(field)
    else setGrid((current) => current.set(drafts[field], null))
  }

  function onDiscreteKey(
    event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    if (
      event.key.toLowerCase() !== 's' ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) toggleSnap()
  }

  return {
    toggleSnap,
    toggleControls,
    onPreset,
    onDivisions,
    onDimension,
    onDimensionBlur,
    onDimensionKey,
    onDiscreteKey,
  }
}
